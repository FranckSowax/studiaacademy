// ============================================
// Demandes du site → conversation dans /messagerie (serveur uniquement)
// ============================================
// Envoie au client un accusé de réception WhatsApp depuis le numéro Studia et
// l'inscrit dans le fil, marqué « venu du site ». L'équipe répond ensuite dans
// la même conversation.

import { randomUUID } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { ancienNumeroGabon, isValidPhone, normalizePhone, sendTextToChat, toChatId } from '@/lib/whatsapp'
import { phonesMatch } from './phones'
import { ingestMessage } from './ingest'
import { envoyerAvecRepli, recordSentMessage } from './send'
import { buildSiteRequestAck, buildSiteRequestNote, type SiteRequest, siteSource } from './site-request-rules'

/** Auteur affiché dans le fil pour les accusés automatiques. */
const SITE_AUTHOR = { id: 'site', name: 'Site Studia' } as const

export type SiteRequestAckResult =
  | { sent: true; conversationId: string }
  | {
      sent: false
      reason: 'numéro invalide' | 'numéro Studia' | 'quota atteint' | 'envoi impossible'
      /** Vrai si la demande est tout de même lisible par l'équipe dans /messagerie. */
      inscrite?: boolean
    }

function isOwnNumber(phone: string): boolean {
  return [process.env.STUDIA_TEAM_PHONE, process.env.NEXT_PUBLIC_WHATSAPP_NUMBER].some(
    (own) => !!own && phonesMatch(own, phone),
  )
}

/**
 * Retrouve la conversation du client (par numéro, quelle que soit la forme de
 * son identifiant WhatsApp) ou la crée, et y enregistre l'origine « site ».
 */
async function upsertSiteConversation(
  phone: string,
  request: SiteRequest,
): Promise<{ id: string; chat_id: string } | null> {
  const admin = createAdminClient()
  const source = siteSource(request)
  const name = request.name?.trim() || null
  const ancien = ancienNumeroGabon(phone)

  const { data: existing, error } = await admin
    .from('wa_conversations')
    .select('id, chat_id, name')
    // WHY: un client connu sous l'ancienne écriture de son numéro garde son fil.
    .in('phone', ancien ? [phone, ancien] : [phone])
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error('[site-request] lecture conversation:', error.code)
    return null
  }

  if (existing) {
    const patch: Record<string, unknown> = { source }
    if (!existing.name && name) patch.name = name
    await admin.from('wa_conversations').update(patch).eq('id', existing.id)
    return existing
  }

  const { data: created, error: insertError } = await admin
    .from('wa_conversations')
    .upsert(
      { chat_id: toChatId(phone), phone, name, status: 'open', source },
      { onConflict: 'chat_id' },
    )
    .select('id, chat_id')
    .single()
  if (insertError) {
    console.error('[site-request] création conversation:', insertError.code)
    return null
  }
  return created
}

/**
 * Inscrit la demande elle-même dans le fil quand l'accusé n'est pas parti.
 * WHY: une conversation sans message n'a ni date ni aperçu ; elle tombe tout en
 * bas de la liste et la demande passe inaperçue.
 */
async function inscrireDemande(conv: { id: string; chat_id: string }, request: SiteRequest): Promise<boolean> {
  const text = buildSiteRequestNote(request)
  try {
    await ingestMessage({
      id: `site:${randomUUID()}`,
      chatId: conv.chat_id,
      fromMe: false,
      type: 'text',
      rawType: null,
      text,
      mediaPath: null,
      mediaKind: null,
      mediaMimetype: null,
      filename: null,
      sentAt: new Date(),
      status: null,
      senderName: request.name?.trim() || null,
      context: {},
      preview: text,
    })
    return true
  } catch (error) {
    console.error('[site-request] demande non inscrite:', error instanceof Error ? error.message : 'erreur')
    return false
  }
}

/**
 * Accuse réception d'une demande faite sur le site : message WhatsApp au
 * client + conversation visible dans /messagerie, à traiter par l'équipe.
 * Si WhatsApp refuse l'accusé, la demande est inscrite dans le fil à sa place.
 * Ne lève jamais.
 *
 * @example
 * await acknowledgeSiteRequest('07 12 34 56', { kind: 'formation', name: 'Marie', title: 'L’IA pour recruter' })
 */
export async function acknowledgeSiteRequest(
  rawPhone: string,
  request: SiteRequest,
): Promise<SiteRequestAckResult> {
  const phone = normalizePhone(rawPhone)
  if (!isValidPhone(phone)) return { sent: false, reason: 'numéro invalide' }
  if (isOwnNumber(phone)) return { sent: false, reason: 'numéro Studia' }
  if (!(await consumeRateLimit(`wa:to:${phone}`, RATE_LIMITS.whatsappPerRecipient))) {
    return { sent: false, reason: 'quota atteint' }
  }

  let conv: { id: string; chat_id: string } | null = null
  try {
    conv = await upsertSiteConversation(phone, request)
    if (!conv) return { sent: false, reason: 'envoi impossible' }

    const texte = buildSiteRequestAck(request)
    const { raw, conversationId } = await envoyerAvecRepli(conv, (chatId) => sendTextToChat(chatId, texte))
    await recordSentMessage(raw, SITE_AUTHOR)

    // WHY: l'accusé est un envoi « de notre part » qui marquerait la conversation
    // comme répondue (ou la laisserait close) ; une nouvelle demande attend
    // pourtant une réponse humaine.
    await createAdminClient().from('wa_conversations').update({ status: 'open' }).eq('id', conversationId)
    return { sent: true, conversationId }
  } catch (error) {
    console.error('[site-request] accusé non envoyé:', error instanceof Error ? error.message : 'erreur')
    return { sent: false, reason: 'envoi impossible', inscrite: conv ? await inscrireDemande(conv, request) : false }
  }
}

/**
 * Envoie au client un message de suivi dans sa conversation /messagerie (créée
 * au besoin) et l'y inscrit. Contrairement à l'accusé, la conversation n'est pas
 * rouverte : le message n'attend pas de réponse de l'équipe. Ne lève jamais.
 */
export async function sendSiteFollowUp(
  rawPhone: string,
  request: SiteRequest,
  text: string,
  author: { id: string; name: string },
): Promise<SiteRequestAckResult> {
  const phone = normalizePhone(rawPhone)
  if (!isValidPhone(phone)) return { sent: false, reason: 'numéro invalide' }
  if (isOwnNumber(phone)) return { sent: false, reason: 'numéro Studia' }
  if (!(await consumeRateLimit(`wa:to:${phone}`, RATE_LIMITS.whatsappPerRecipient))) {
    return { sent: false, reason: 'quota atteint' }
  }
  try {
    const conv = await upsertSiteConversation(phone, request)
    if (!conv) return { sent: false, reason: 'envoi impossible' }
    const { raw, conversationId } = await envoyerAvecRepli(conv, (chatId) => sendTextToChat(chatId, text))
    await recordSentMessage(raw, author)
    return { sent: true, conversationId }
  } catch (error) {
    console.error('[site-request] suivi non envoyé:', error instanceof Error ? error.message : 'erreur')
    return { sent: false, reason: 'envoi impossible' }
  }
}
