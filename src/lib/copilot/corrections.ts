// ============================================
// Copilote — corrections humaines (serveur uniquement)
// ============================================
// Une correction est stockée à part de l'analyse (wa_copilot_fields) : une
// ré-analyse ne l'écrase jamais. Seul un humain la retire (« rendre à
// l'analyse »). Chaque geste est journalisé, sans la valeur saisie.

import type { InboxIdentity } from '@/lib/inbox/identity'
import { createAdminClient } from '@/lib/supabase/admin'
import type { AuditAction } from './audit-rules'
import { readStoredAnalysis } from './analysis-rules'
import { isCriterionKey } from './criteria'
import { isFactKey } from './facts'
import { validateCorrection, type Correction, type FieldKind } from './fields'
import { getCopilotSettings, logCopilotEvent } from './service'

type Db = ReturnType<typeof createAdminClient>
type Actor = Pick<InboxIdentity, 'id' | 'name'>

export class CorrectionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message)
    this.name = 'CorrectionError'
  }
}

function auditAction(c: Pick<Correction, 'kind' | 'state'>): AuditAction {
  if (c.kind === 'intent') return 'intent.force'
  return c.state === 'confirmed' ? 'field.confirm' : c.state === 'cleared' ? 'field.clear' : 'field.correct'
}

async function ensureConversation(db: Db, conversationId: string): Promise<void> {
  const settings = await getCopilotSettings(db)
  if (!settings.enabled) throw new CorrectionError('Le copilote est coupé dans les réglages.', 409)
  const { data } = await db.from('wa_conversations').select('id').eq('id', conversationId).maybeSingle()
  if (!data) throw new CorrectionError('Conversation introuvable', 404)
}

/** Intention de la dernière analyse du copilote (null s'il n'y en a pas). */
async function analysedIntent(db: Db, conversationId: string): Promise<string | null> {
  const { data } = await db.from('wa_copilot_analyses').select('result').eq('conversation_id', conversationId).maybeSingle()
  return data ? readStoredAnalysis((data as { result: unknown }).result).intent : null
}

/**
 * Enregistre une correction, une confirmation ou un effacement.
 * La valeur est relue et validée ici, quoi qu'envoie le navigateur.
 *
 * @example
 * await saveCorrection(id, me, { kind: 'criterion', key: 'participants', state: 'corrected', value: '8' })
 */
export async function saveCorrection(conversationId: string, me: Actor, raw: unknown, deps: { db?: Db } = {}): Promise<Correction> {
  const db = deps.db ?? createAdminClient()
  const correction = validateCorrection(raw)
  if (!correction) throw new CorrectionError('Correction invalide : information inconnue ou valeur incorrecte.')
  await ensureConversation(db, conversationId)

  const { error } = await db.from('wa_copilot_fields').upsert(
    {
      conversation_id: conversationId,
      kind: correction.kind,
      key: correction.key,
      state: correction.state,
      value: correction.value,
      author_id: me.id,
      author_name: me.name.slice(0, 120),
    },
    { onConflict: 'conversation_id,kind,key' },
  )
  if (error) throw new Error(`correction: ${error.code ?? ''}`)

  if (correction.kind === 'intent') {
    const intent = correction.state === 'corrected' ? String(correction.value) : await analysedIntent(db, conversationId)
    await db.from('wa_conversations').update({ copilot_intent: intent }).eq('id', conversationId)
  }

  await logCopilotEvent(
    {
      actor: me,
      action: auditAction(correction),
      conversationId,
      // WHY: la valeur saisie peut être une donnée personnelle (métier, structure) :
      // seule l'intention, qui n'en est pas une, est journalisée en clair.
      details: { kind: correction.kind, key: correction.key, state: correction.state, ...(correction.kind === 'intent' ? { to: correction.value } : {}) },
    },
    db,
  )
  return correction
}

/**
 * Rend une information à l'analyse : la correction est retirée, la valeur
 * détectée (s'il y en a une) s'affiche de nouveau.
 */
export async function resetCorrection(
  conversationId: string,
  me: Actor,
  raw: unknown,
  deps: { db?: Db } = {},
): Promise<void> {
  const db = deps.db ?? createAdminClient()
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const kind = r.kind as FieldKind
  const valid =
    (kind === 'criterion' && isCriterionKey(r.key)) || (kind === 'fact' && isFactKey(r.key)) || (kind === 'intent' && r.key === 'intent')
  if (!valid) throw new CorrectionError('Information inconnue.')
  await ensureConversation(db, conversationId)

  const { error } = await db
    .from('wa_copilot_fields')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('kind', kind)
    .eq('key', String(r.key))
  if (error) throw new Error(`correction: ${error.code ?? ''}`)

  if (kind === 'intent') {
    await db.from('wa_conversations').update({ copilot_intent: await analysedIntent(db, conversationId) }).eq('id', conversationId)
  }
  await logCopilotEvent({ actor: me, action: 'field.reset', conversationId, details: { kind, key: String(r.key) } }, db)
}
