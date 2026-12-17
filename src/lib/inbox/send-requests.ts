// ============================================
// Envois idempotents de la messagerie (serveur uniquement)
// ============================================
// Chaque envoi déclenché depuis l'écran porte un identifiant de demande
// (uuid créé par le navigateur). Le serveur l'enregistre AVANT d'envoyer ;
// la clé primaire de wa_send_requests garantit en base qu'une même demande
// ne part qu'une fois :
// - déjà envoyée → rien ne repart, la route répond « déjà traité » ;
// - en cours (moins de 2 min) → refus « envoi déjà en cours » ;
// - échouée, ou restée en cours plus de 2 min → un nouvel essai est permis.
// Aucun corps de message n'est stocké.

import { createAdminClient } from '@/lib/supabase/admin'

type Db = ReturnType<typeof createAdminClient>

export type SendKind = 'text' | 'library' | 'selection' | 'cover' | 'cart'

/** Au-delà, une demande restée « en cours » est tenue pour interrompue. */
export const PENDING_STALE_MS = 120_000

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Table absente : Postgres (42P01) ou cache de schéma PostgREST (PGRST205). */
const TABLE_MISSING = new Set(['42P01', 'PGRST205'])

/** La même demande est encore en cours : ne rien renvoyer. */
export class SendInProgressError extends Error {
  constructor() {
    super('Envoi déjà en cours : patientez quelques secondes.')
    this.name = 'SendInProgressError'
  }
}

/** Identifiant réutilisé pour une autre conversation ou mal formé. */
export class SendRequestMismatchError extends Error {
  constructor() {
    super('Identifiant de demande invalide.')
    this.name = 'SendRequestMismatchError'
  }
}

/** Identifiant de demande lu dans le corps d'une requête (`requestId`), ou null. */
export function requestIdOf(body: unknown): string | null {
  const v = body && typeof body === 'object' ? (body as { requestId?: unknown }).requestId : null
  return typeof v === 'string' && v ? v : null
}

/** Statut HTTP d'une erreur d'idempotence (null si ce n'en est pas une). */
export function onceErrorStatus(error: unknown): 409 | 400 | null {
  if (error instanceof SendInProgressError) return 409
  if (error instanceof SendRequestMismatchError) return 400
  return null
}

export type OnceOutcome<T> = { replayed: false; value: T } | { replayed: true; result: Record<string, unknown> | null }

export interface OnceInput {
  /** Absent : ancien écran, l'envoi part sans protection (compatibilité). */
  requestId?: string | null
  conversationId: string | null
  kind: SendKind
  actorId: string
}

/**
 * Exécute `send` une seule fois par identifiant de demande.
 * `ref` extrait de la valeur renvoyée ce qu'il faut garder pour un rejeu
 * (jamais de texte de message).
 *
 * @example
 * const once = await runOnce({ requestId, conversationId, kind: 'text', actorId: me.id }, () => sendFromInbox(…))
 * if (once.replayed) return NextResponse.json({ ok: true, replayed: true })
 */
export async function runOnce<T>(
  input: OnceInput,
  send: () => Promise<T>,
  options: { ref?: (value: T) => Record<string, unknown> | null; db?: Db; now?: Date } = {},
): Promise<OnceOutcome<T>> {
  if (!input.requestId) return { replayed: false, value: await send() }
  if (!UUID_RE.test(input.requestId)) throw new SendRequestMismatchError()
  const db = options.db ?? createAdminClient()
  const requestId = input.requestId.toLowerCase()
  const now = options.now ?? new Date()

  const { error: insertError } = await db.from('wa_send_requests').insert({
    request_id: requestId,
    conversation_id: input.conversationId,
    kind: input.kind,
    status: 'pending',
    actor_id: input.actorId,
  })

  if (insertError) {
    // WHY: déployée avant sa migration, la protection ne doit pas casser la
    // messagerie : sans table, l'envoi part comme avant (signalé en log).
    if (TABLE_MISSING.has(String(insertError.code))) {
      console.warn('[inbox-send] wa_send_requests absente : envoi sans protection contre les doublons (migration à appliquer)')
      return { replayed: false, value: await send() }
    }
    if (insertError.code !== '23505') throw new Error(`demande d'envoi: ${insertError.code ?? ''}`)
    const { data: existing } = await db.from('wa_send_requests').select('*').eq('request_id', requestId).maybeSingle()
    const row = existing as Record<string, unknown> | null
    if (!row) throw new SendInProgressError()
    if (row.conversation_id !== input.conversationId || row.kind !== input.kind) throw new SendRequestMismatchError()
    if (row.status === 'sent') return { replayed: true, result: (row.result as Record<string, unknown> | null) ?? null }

    const stale = now.getTime() - new Date(String(row.updated_at)).getTime() > PENDING_STALE_MS
    if (row.status === 'pending' && !stale) throw new SendInProgressError()
    // Échouée ou interrompue : un seul nouvel essai prend la main (écriture conditionnelle).
    const { data: claimed } = await db
      .from('wa_send_requests')
      .update({ status: 'pending', actor_id: input.actorId })
      .eq('request_id', requestId)
      .eq('updated_at', row.updated_at)
      .select('request_id')
    if (!claimed || claimed.length !== 1) throw new SendInProgressError()
  }

  try {
    const value = await send()
    await db
      .from('wa_send_requests')
      .update({ status: 'sent', result: options.ref ? options.ref(value) : null })
      .eq('request_id', requestId)
    return { replayed: false, value }
  } catch (error) {
    await db.from('wa_send_requests').update({ status: 'failed' }).eq('request_id', requestId)
    throw error
  }
}
