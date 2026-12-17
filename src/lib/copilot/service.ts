// ============================================
// Copilote — services serveur du socle : réglages, audit, verrou d'analyse
// ============================================
// Serveur uniquement (clé de service). Chaque fonction reçoit son client de
// base en paramètre, avec une valeur par défaut : c'est ce qui permet de la
// tester avec une fausse base.

import { createAdminClient } from '@/lib/supabase/admin'
import type { InboxIdentity } from '@/lib/inbox/identity'
import { isAuditAction, sanitizeAuditDetails, type AuditAction } from './audit-rules'
import {
  COPILOT_SETTINGS_KEY,
  lockExpiredBefore,
  patchCopilotSettings,
  readCopilotSettings,
  type CopilotSettings,
} from './settings-rules'

type Db = ReturnType<typeof createAdminClient>

/** Arrêt d'urgence par variable d'environnement : INBOX_COPILOT_DISABLED=true. */
export function copilotForcedOff(env: NodeJS.ProcessEnv = process.env): boolean {
  return /^(1|true|yes|oui)$/i.test(env.INBOX_COPILOT_DISABLED?.trim() ?? '')
}

/**
 * Réglages du copilote, relus et bornés. Base illisible → réglages par
 * défaut : le copilote ne bloque jamais la messagerie.
 */
export async function getCopilotSettings(db: Db = createAdminClient()): Promise<CopilotSettings> {
  const { data, error } = await db.from('wa_settings').select('value').eq('key', COPILOT_SETTINGS_KEY).maybeSingle()
  if (error) console.error('[copilot] réglages illisibles:', error.code ?? 'erreur')
  return readCopilotSettings(data?.value ?? null, copilotForcedOff())
}

/**
 * Enregistre une modification partielle des réglages (administrateurs
 * seulement, vérifié par la route) et la journalise.
 */
export async function saveCopilotSettings(
  me: Pick<InboxIdentity, 'id' | 'name'>,
  patch: unknown,
  db: Db = createAdminClient(),
): Promise<CopilotSettings> {
  const { data } = await db.from('wa_settings').select('value').eq('key', COPILOT_SETTINGS_KEY).maybeSingle()
  const current = readCopilotSettings(data?.value ?? null)
  const next = patchCopilotSettings(current, patch)
  const { error } = await db.from('wa_settings').upsert({ key: COPILOT_SETTINGS_KEY, value: next }, { onConflict: 'key' })
  if (error) throw new Error(`réglages du copilote: ${error.code ?? ''}`)

  const changed: Record<string, unknown> = {}
  for (const k of Object.keys(next) as (keyof CopilotSettings)[]) if (next[k] !== current[k]) changed[k] = next[k]
  if (Object.keys(changed).length > 0) await logCopilotEvent({ actor: me, action: 'settings.update', details: changed }, db)
  return { ...next, enabled: copilotForcedOff() ? false : next.enabled }
}

export interface CopilotEvent {
  actor: Pick<InboxIdentity, 'id' | 'name'>
  action: AuditAction
  conversationId?: string | null
  details?: unknown
}

/**
 * Inscrit une action au journal. Ne lève jamais : un journal indisponible
 * ne doit pas faire échouer l'action déjà faite (l'échec est signalé en log,
 * sans contenu).
 */
export async function logCopilotEvent(event: CopilotEvent, db: Db = createAdminClient()): Promise<void> {
  if (!isAuditAction(event.action)) return
  try {
    const { error } = await db.from('wa_copilot_audit').insert({
      actor_id: event.actor.id,
      actor_name: event.actor.name.slice(0, 120),
      action: event.action,
      conversation_id: event.conversationId ?? null,
      details: sanitizeAuditDetails(event.details),
    })
    if (error) console.error('[copilot] journal non écrit:', error.code ?? 'erreur')
  } catch {
    console.error('[copilot] journal non écrit')
  }
}

/**
 * Prend le verrou d'analyse d'une conversation s'il est libre ou périmé.
 * L'écriture est conditionnelle : deux demandes simultanées ne peuvent pas
 * l'obtenir toutes les deux.
 *
 * @returns true si le verrou est pris par cet appel.
 */
export async function acquireAnalysisLock(
  conversationId: string,
  lockSeconds: number,
  now: Date = new Date(),
  db: Db = createAdminClient(),
): Promise<boolean> {
  const cutoff = lockExpiredBefore(now, lockSeconds)
  const { data, error } = await db
    .from('wa_conversations')
    .update({ copilot_lock_at: now.toISOString() })
    .eq('id', conversationId)
    .or(`copilot_lock_at.is.null,copilot_lock_at.lt."${cutoff}"`)
    .select('id')
  if (error) {
    console.error('[copilot] verrou indisponible:', error.code ?? 'erreur')
    return false
  }
  return (data ?? []).length === 1
}

/** Libère le verrou d'analyse (à appeler dans un finally). */
export async function releaseAnalysisLock(conversationId: string, db: Db = createAdminClient()): Promise<void> {
  const { error } = await db.from('wa_conversations').update({ copilot_lock_at: null }).eq('id', conversationId)
  if (error) console.error('[copilot] verrou non libéré:', error.code ?? 'erreur')
}
