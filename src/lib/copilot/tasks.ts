// ============================================
// Copilote — tâches et relances (serveur uniquement)
// ============================================
// Créer, fermer, lister une tâche ; « Mes actions du jour ». Aucune fonction
// n'envoie de message : une relance porte un brouillon qu'un humain relit
// et envoie depuis la conversation. Le journal d'audit ne garde ni le
// brouillon ni l'intitulé (src/lib/copilot/audit-rules.ts).

import { randomUUID } from 'node:crypto'
import { getAppConfig } from '@/lib/config/app-config'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCopilotSettings, logCopilotEvent } from './service'
import {
  cancelledByReply,
  CLOSE_REASONS,
  defaultDueAt,
  dueBucket,
  TASK_KINDS,
  TASK_KIND_KEYS,
  TASK_STATUSES,
  TODAY_WINDOW_MS,
  validateTaskInput,
  DEFAULT_FOLLOW_UP_DRAFT,
  type CloseReason,
  type DueBucket,
  type TaskKind,
  type TaskStatus,
} from './task-rules'

type Db = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>

export interface Actor {
  id: string
  name: string
  role?: 'admin' | 'collab'
}

export interface TaskView {
  id: string
  conversationId: string
  kind: TaskKind
  kindLabel: string
  dueAt: string
  bucket: DueBucket
  label: string | null
  draft: string | null
  assigneeId: string | null
  assigneeName: string | null
  status: TaskStatus
  statusLabel: string
  closeReason: CloseReason | null
  closeReasonLabel: string | null
  closedAt: string | null
  createdById: string
  createdByName: string | null
  createdAt: string
}

export interface ActionItem extends TaskView {
  conversationName: string
}

/** Erreur lisible par l'équipe, avec son code HTTP. */
export class TaskError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export const TASK_COLS =
  'id, conversation_id, kind, due_at, label, draft, assignee_id, assignee_name, status, close_reason, closed_at, closed_by, created_by, created_by_name, created_at'
const CLOSED_SHOWN = 10
const ACTIONS_LIMIT = 500

/** Un transfert fermé par son destinataire est accepté ou refusé, pas « fait » ou « annulé ». */
function closeLabel(r: Row, reason: CloseReason | null): string | null {
  if (!reason) return null
  if (r.kind === 'transfer' && r.closed_by === r.assignee_id) return r.status === 'done' ? 'Accepté' : 'Refusé'
  return CLOSE_REASONS[reason]
}

export function toView(r: Row, now: Date): TaskView {
  const kind = r.kind as TaskKind
  const status = r.status as TaskStatus
  const closeReason = (r.close_reason as CloseReason | null) ?? null
  return {
    id: String(r.id),
    conversationId: String(r.conversation_id),
    kind,
    kindLabel: TASK_KINDS[kind]?.label ?? String(r.kind),
    dueAt: String(r.due_at),
    bucket: dueBucket(String(r.due_at), now, getAppConfig().country.timezone),
    label: (r.label as string | null) ?? null,
    draft: (r.draft as string | null) ?? null,
    assigneeId: (r.assignee_id as string | null) ?? null,
    assigneeName: (r.assignee_name as string | null) ?? null,
    status,
    statusLabel: TASK_STATUSES[status] ?? String(r.status),
    closeReason,
    closeReasonLabel: closeLabel(r, closeReason),
    closedAt: (r.closed_at as string | null) ?? null,
    createdById: String(r.created_by ?? ''),
    createdByName: (r.created_by_name as string | null) ?? null,
    createdAt: String(r.created_at),
  }
}

/**
 * Ferme les relances ouvertes dont le client a écrit depuis leur création.
 * Fait à la lecture : aucune tâche planifiée, aucun crochet sur la réception.
 * L'écriture est conditionnelle (status = open) : une tâche fermée entre-temps
 * par un humain le reste.
 */
async function reconcileReplies(rows: Row[], db: Db, now: Date): Promise<void> {
  const followUps = rows.filter((r) => r.kind === 'follow_up' && r.status === 'open')
  if (followUps.length === 0) return
  const convIds = [...new Set(followUps.map((r) => String(r.conversation_id)))]
  const { data } = await db.from('wa_conversations').select('id, last_inbound_at').in('id', convIds)
  const lastInbound = new Map(((data ?? []) as Row[]).map((c) => [String(c.id), (c.last_inbound_at as string | null) ?? null]))
  const toCancel = followUps.filter((r) =>
    cancelledByReply(
      { kind: String(r.kind), status: String(r.status), created_at: String(r.created_at) },
      lastInbound.get(String(r.conversation_id)) ?? null,
    ),
  )
  if (toCancel.length === 0) return
  const closed = { status: 'cancelled', close_reason: 'client_replied', closed_at: now.toISOString(), closed_by: 'system' }
  const { error } = await db
    .from('wa_copilot_tasks')
    .update(closed)
    .in(
      'id',
      toCancel.map((r) => String(r.id)),
    )
    .eq('status', 'open')
  if (error) {
    console.error('[copilot-tasks] relances non annulées:', error.code ?? 'erreur')
    return
  }
  for (const r of toCancel) Object.assign(r, closed)
}

/** Tâches d'une conversation : ouvertes (par échéance) et les dernières fermées. */
export async function listConversationTasks(
  conversationId: string,
  deps: { db?: Db; now?: Date } = {},
): Promise<{ open: TaskView[]; closed: TaskView[] }> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const { data, error } = await db
    .from('wa_copilot_tasks')
    .select(TASK_COLS)
    .eq('conversation_id', conversationId)
    .order('due_at', { ascending: true })
    .limit(100)
  if (error) throw new TaskError(500, 'Tâches indisponibles')
  const rows = (data ?? []) as Row[]
  await reconcileReplies(rows, db, now)
  const views = rows.map((r) => toView(r, now))
  return {
    open: views.filter((v) => v.status === 'open'),
    closed: views
      .filter((v) => v.status !== 'open')
      .sort((a, b) => ((a.closedAt ?? '') < (b.closedAt ?? '') ? 1 : -1))
      .slice(0, CLOSED_SHOWN),
  }
}

/** Valeurs proposées dans le formulaire de création (échéance par type, brouillon de relance). */
export async function taskDefaults(deps: { db?: Db; now?: Date } = {}) {
  const now = deps.now ?? new Date()
  const settings = await getCopilotSettings(deps.db ?? createAdminClient())
  return {
    // Un transfert a son propre formulaire (il change de responsable une fois accepté).
    kinds: TASK_KIND_KEYS.filter((k) => k !== 'transfer').map((k) => ({ key: k, label: TASK_KINDS[k].label, dueAt: defaultDueAt(k, now, settings.followUpAfterHours) })),
    followUpDraft: DEFAULT_FOLLOW_UP_DRAFT,
  }
}

/** Nom du destinataire, vérifié : compte actif ayant la messagerie. */
async function assigneeName(assigneeId: string, actor: Actor, db: Db): Promise<string> {
  if (assigneeId === actor.id) return actor.name
  const { data } = await db
    .from('collaborators')
    .select('user_id, full_name, role, is_active')
    .eq('user_id', assigneeId)
    .maybeSingle()
  const c = data as Row | null
  // WHY: un formateur n'a pas la messagerie, un compte inactif ne verrait jamais la tâche.
  if (!c || c.role === 'formateur' || c.is_active !== true) throw new TaskError(400, 'Destinataire inconnu ou inactif')
  return String(c.full_name ?? '')
}

/**
 * Crée une tâche sur une conversation. Sans destinataire, elle revient à
 * son auteur (elle doit toujours apparaître dans « Mes actions » de quelqu'un).
 */
export async function createTask(
  conversationId: string,
  raw: unknown,
  actor: Actor,
  deps: { db?: Db; now?: Date; transfer?: boolean } = {},
): Promise<TaskView> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const parsed = validateTaskInput(raw, now)
  if (!parsed.ok) throw new TaskError(400, parsed.reason)
  const input = parsed.value
  // WHY: un transfert a ses propres vérifications (transfer.ts) ; il ne se crée pas comme une tâche ordinaire.
  if (input.kind === 'transfer' && !deps.transfer) throw new TaskError(400, 'Utilisez « Transférer »')

  const { data: conv } = await db.from('wa_conversations').select('id').eq('id', conversationId).maybeSingle()
  if (!conv) throw new TaskError(404, 'Conversation introuvable')

  const assigneeId = input.assigneeId ?? actor.id
  const row: Row = {
    id: randomUUID(),
    conversation_id: conversationId,
    kind: input.kind,
    due_at: input.dueAt,
    label: input.label,
    draft: input.draft,
    assignee_id: assigneeId,
    assignee_name: await assigneeName(assigneeId, actor, db),
    status: 'open',
    created_by: actor.id,
    created_by_name: actor.name,
  }
  const { error } = await db.from('wa_copilot_tasks').insert(row)
  if (error) throw new TaskError(500, 'Tâche non enregistrée')

  await logCopilotEvent(
    {
      actor,
      action: input.kind === 'transfer' ? 'transfer' : 'task.create',
      conversationId,
      details: {
        ...(input.kind === 'transfer' ? { step: 'request' } : {}),
        kind: input.kind,
        assignedToOther: assigneeId !== actor.id,
        dueInHours: Math.round((new Date(input.dueAt).getTime() - now.getTime()) / 3600_000),
      },
    },
    db,
  )
  return toView({ ...row, created_at: now.toISOString() }, now)
}

/**
 * Ferme une tâche ouverte (faite ou annulée). Une tâche déjà fermée n'est
 * pas rouverte ni refermée : la réponse le dit (409).
 */
export async function closeTask(
  taskId: string,
  outcome: 'done' | 'cancelled',
  actor: Actor,
  deps: { db?: Db; now?: Date } = {},
): Promise<TaskView> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const { data: existing } = await db.from('wa_copilot_tasks').select('id, kind, created_by').eq('id', taskId).maybeSingle()
  if (!existing) throw new TaskError(404, 'Tâche introuvable')
  const before = existing as Row
  if (before.kind === 'transfer') {
    if (outcome === 'done') throw new TaskError(400, 'Un transfert s’accepte ou se refuse')
    if (before.created_by !== actor.id && actor.role !== 'admin') throw new TaskError(403, 'Seul son auteur peut annuler ce transfert')
  }
  const { data, error } = await db
    .from('wa_copilot_tasks')
    .update({ status: outcome, close_reason: outcome, closed_at: now.toISOString(), closed_by: actor.id })
    .eq('id', taskId)
    .eq('status', 'open')
    .select(TASK_COLS)
  if (error) throw new TaskError(500, 'Tâche non mise à jour')
  const row = ((data ?? []) as Row[])[0]
  if (!row) throw new TaskError(409, 'Cette tâche est déjà fermée')
  await logCopilotEvent(
    {
      actor,
      action: outcome === 'done' ? 'task.done' : 'task.cancel',
      conversationId: String(row.conversation_id),
      details: { kind: String(row.kind) },
    },
    db,
  )
  return toView(row, now)
}

function contactName(c: Row | undefined): string {
  if (!c) return 'Conversation'
  if (typeof c.name === 'string' && c.name.trim()) return c.name.trim()
  return typeof c.phone === 'string' && c.phone ? `+${c.phone}` : 'Contact'
}

/**
 * « Mes actions du jour » : tâches ouvertes en retard ou dues aujourd'hui
 * (fuseau de l'entreprise). « Les miennes » = celles qui me sont destinées.
 */
export async function listActions(
  input: { me: Actor; scope: 'mine' | 'all' },
  deps: { db?: Db; now?: Date } = {},
): Promise<{ items: ActionItem[]; counts: { overdue: number; today: number; transfers: number }; meId: string }> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const { data, error } = await db
    .from('wa_copilot_tasks')
    .select(TASK_COLS)
    .eq('status', 'open')
    .lte('due_at', new Date(now.getTime() + TODAY_WINDOW_MS).toISOString())
    .order('due_at', { ascending: true })
    .limit(ACTIONS_LIMIT)
  if (error) throw new TaskError(500, 'Actions indisponibles')

  let rows = (data ?? []) as Row[]
  if (input.scope === 'mine') rows = rows.filter((r) => r.assignee_id === input.me.id)
  await reconcileReplies(rows, db, now)
  const views = rows
    .filter((r) => r.status === 'open')
    .map((r) => toView(r, now))
    // Un transfert attend une réponse : montré même si son échéance tombe après minuit.
    .filter((v) => v.bucket !== 'later' || v.kind === 'transfer')

  const convIds = [...new Set(views.map((v) => v.conversationId))]
  const names = new Map<string, Row>()
  if (convIds.length > 0) {
    const { data: convs } = await db.from('wa_conversations').select('id, name, phone').in('id', convIds)
    for (const c of (convs ?? []) as Row[]) names.set(String(c.id), c)
  }
  const items = views.map((v) => ({ ...v, conversationName: contactName(names.get(v.conversationId)) }))
  return {
    items,
    counts: {
      overdue: items.filter((i) => i.kind !== 'transfer' && i.bucket === 'overdue').length,
      today: items.filter((i) => i.kind !== 'transfer' && i.bucket === 'today').length,
      transfers: items.filter((i) => i.kind === 'transfer').length,
    },
    meId: input.me.id,
  }
}
