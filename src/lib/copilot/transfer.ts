// ============================================
// Copilote — transfert d'une conversation à un collègue (serveur uniquement)
// ============================================
// Un transfert est une tâche « transfer » confiée à un collègue. La
// conversation ne change de responsable QUE si le destinataire accepte :
// d'ici là, elle reste suivie par la même personne. Un refus rend la main à
// l'auteur, avec une tâche qui le lui dit. Rien n'est envoyé au client.

import { randomUUID } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { logCopilotEvent } from './service'
import { defaultDueAt } from './task-rules'
import { createTask, TASK_COLS, TaskError, toView, type Actor, type TaskView } from './tasks'

type Db = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>

/**
 * Propose la conversation à un collègue actif. Un seul transfert en attente
 * par conversation ; on ne transfère pas la conversation suivie par un autre
 * (sauf administrateur), comme pour « Libérer ».
 */
export async function requestTransfer(
  conversationId: string,
  raw: unknown,
  actor: Actor,
  deps: { db?: Db; now?: Date } = {},
): Promise<TaskView> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const r = (raw && typeof raw === 'object' ? raw : {}) as Row
  const toId = typeof r.toId === 'string' ? r.toId.trim() : ''
  if (!toId) throw new TaskError(400, 'Choisissez un collègue')
  if (toId === actor.id) throw new TaskError(400, 'Cette conversation ne peut pas vous être transférée par vous-même')

  const { data } = await db.from('wa_conversations').select('id, assigned_to').eq('id', conversationId).maybeSingle()
  const conv = data as Row | null
  if (!conv) throw new TaskError(404, 'Conversation introuvable')
  if (conv.assigned_to === toId) throw new TaskError(409, 'Ce collègue suit déjà la conversation')
  if (conv.assigned_to && conv.assigned_to !== actor.id && actor.role !== 'admin') {
    throw new TaskError(403, 'Conversation suivie par une autre personne')
  }

  const { data: pending, error } = await db
    .from('wa_copilot_tasks')
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('kind', 'transfer')
    .eq('status', 'open')
    .limit(1)
  if (error) throw new TaskError(500, 'Transfert indisponible')
  if (((pending ?? []) as Row[]).length > 0) throw new TaskError(409, 'Un transfert attend déjà une réponse')

  // Le délai d'un transfert est fixe (task-rules.ts) : le réglage des relances ne s'applique pas.
  return createTask(conversationId, { kind: 'transfer', dueAt: defaultDueAt('transfer', now, 0), label: r.reason, assigneeId: toId }, actor, {
    db,
    now,
    transfer: true,
  })
}

/**
 * Réponse du destinataire. Accepter lui attribue la conversation ; refuser
 * la laisse à son responsable et prévient l'auteur par une tâche.
 *
 * @throws TaskError 403 si le transfert est destiné à un autre, 409 s'il est déjà fermé.
 */
export async function answerTransfer(
  taskId: string,
  answer: 'accepted' | 'declined',
  actor: Actor,
  deps: { db?: Db; now?: Date } = {},
): Promise<TaskView> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const outcome = answer === 'accepted' ? 'done' : 'cancelled'

  // Écriture conditionnelle : deux réponses simultanées ne passent pas toutes les deux.
  const { data, error } = await db
    .from('wa_copilot_tasks')
    .update({ status: outcome, close_reason: outcome, closed_at: now.toISOString(), closed_by: actor.id })
    .eq('id', taskId)
    .eq('kind', 'transfer')
    .eq('status', 'open')
    .eq('assignee_id', actor.id)
    .select(TASK_COLS)
  if (error) throw new TaskError(500, 'Réponse non enregistrée')
  const row = ((data ?? []) as Row[])[0]
  if (!row) {
    const { data: found } = await db.from('wa_copilot_tasks').select('kind, status, assignee_id').eq('id', taskId).maybeSingle()
    const task = found as Row | null
    if (!task || task.kind !== 'transfer') throw new TaskError(404, 'Transfert introuvable')
    throw task.assignee_id === actor.id
      ? new TaskError(409, 'Ce transfert est déjà fermé')
      : new TaskError(403, 'Ce transfert est destiné à une autre personne')
  }

  const conversationId = String(row.conversation_id)
  if (answer === 'accepted') {
    const { error: assignError } = await db
      .from('wa_conversations')
      .update({ assigned_to: actor.id, assigned_name: actor.name, assigned_at: now.toISOString() })
      .eq('id', conversationId)
    if (assignError) {
      // Ni acceptée à moitié ni perdue : le transfert redevient en attente.
      await db.from('wa_copilot_tasks').update({ status: 'open', close_reason: null, closed_at: null, closed_by: null }).eq('id', taskId)
      throw new TaskError(500, 'Conversation non attribuée, réessayez')
    }
  } else {
    const { error: noticeError } = await db.from('wa_copilot_tasks').insert({
      id: randomUUID(),
      conversation_id: conversationId,
      kind: 'verification',
      due_at: now.toISOString(),
      label: `Transfert refusé par ${actor.name}`.slice(0, 140),
      draft: null,
      assignee_id: row.created_by,
      assignee_name: row.created_by_name,
      status: 'open',
      created_by: actor.id,
      created_by_name: actor.name,
    })
    if (noticeError) console.error('[copilot-transfer] auteur non prévenu:', noticeError.code ?? 'erreur')
  }

  await logCopilotEvent(
    { actor, action: 'transfer', conversationId, details: { step: answer === 'accepted' ? 'accept' : 'decline' } },
    db,
  )
  return toView(row, now)
}
