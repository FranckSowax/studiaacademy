// ============================================
// Envoi depuis la messagerie (serveur uniquement)
// ============================================

import { createAdminClient } from '@/lib/supabase/admin'
import { WahaSendError, markChatSeen, sendMediaToChat, sendTextToChat, trouverAutreChat } from '@/lib/whatsapp'
import { toThreadMessage, type ThreadMessageDto } from './dto'
import type { InboxIdentity } from './identity'
import { ingestMessage } from './ingest'
import { mediaKindForMime, readLibraryFile, WHATSAPP_MAX_BYTES } from './library'
import { fetchLinkPreviewImage } from './link-preview'
import { describeWahaMessage } from './waha-message'

export const MAX_TEXT_LENGTH = 4096

export type InboxSendPayload =
  | { kind: 'text'; text: string }
  | { kind: 'library'; libraryId: string; caption?: string }

export class InboxSendError extends Error {}

/**
 * Inscrit dans le fil un message que NOUS venons d'envoyer, avec son auteur.
 * Crée la conversation au besoin et la marque répondue (via la règle
 * commune). Ne lève jamais : l'envoi WhatsApp est déjà parti, un échec
 * d'enregistrement ne doit pas le faire passer pour un échec d'envoi.
 *
 * @returns l'identifiant WAHA du message, ou null si non interprétable.
 */
export async function recordSentMessage(
  raw: unknown,
  author: Pick<InboxIdentity, 'id' | 'name'>,
): Promise<string | null> {
  try {
    const described = describeWahaMessage(raw)
    if (described.kind !== 'message') {
      console.warn('[inbox-send] réponse WAHA non interprétable:', described.reason)
      return null
    }
    await ingestMessage(described.message, { sentBy: author.id, senderName: author.name })
    return described.message.id
  } catch (error) {
    console.error('[inbox-send] enregistrement échoué:', error instanceof Error ? error.message : 'erreur')
    return null
  }
}

/**
 * Envoie un texte ; s'il contient un lien dont la page a une image de
 * partage, l'envoie en photo avec le texte en légende (aperçu visible chez
 * le client). Sinon, ou si l'envoi de la photo échoue, envoie le texte seul.
 */
async function sendTextWithLinkPreview(chatId: string, text: string): Promise<unknown> {
  const image = await fetchLinkPreviewImage(text)
  if (image) {
    try {
      return await sendMediaToChat(chatId, 'image', image, text)
    } catch (error) {
      console.warn('[inbox-send] aperçu du lien non envoyé, repli en texte:', error instanceof Error ? error.message : 'erreur')
    }
  }
  return sendTextToChat(chatId, text)
}

/**
 * Envoie dans une conversation ; si WhatsApp refuse le numéro, réessaie à
 * l'adresse sous laquelle il connaît ce compte (voir trouverAutreChat).
 * Lève l'erreur d'origine s'il n'y en a pas d'autre.
 *
 * @returns le message WAHA créé et la conversation où il s'inscrit.
 */
export async function envoyerAvecRepli(
  conv: { id: string; chat_id: string },
  envoyer: (chatId: string) => Promise<unknown>,
): Promise<{ raw: unknown; conversationId: string }> {
  try {
    return { raw: await envoyer(conv.chat_id), conversationId: conv.id }
  } catch (error) {
    // WHY: sans statut HTTP (délai dépassé), le message a pu partir : on ne renvoie pas.
    const autre =
      error instanceof WahaSendError && error.status !== null
        ? await trouverAutreChat(conv.chat_id, error.adresseInconnue)
        : null
    if (!autre) throw error
    // La conversation suit le compte trouvé AVANT l'envoi, pour que l'écho et les
    // réponses du client retombent dans le même fil. Si ce compte a déjà sa propre
    // conversation, la base refuse la mise à jour et le message s'inscrit là-bas.
    const admin = createAdminClient()
    const { error: refus } = await admin
      .from('wa_conversations')
      .update({ chat_id: autre.chatId, phone: autre.phone })
      .eq('id', conv.id)
    let conversationId = conv.id
    if (refus) {
      const { data: fil } = await admin.from('wa_conversations').select('id').eq('chat_id', autre.chatId).maybeSingle()
      if (fil) conversationId = fil.id as string
    }
    return { raw: await envoyer(autre.chatId), conversationId }
  }
}

/**
 * Envoie un texte ou un fichier de la médiathèque dans une conversation,
 * l'inscrit avec son auteur, et attribue la conversation à la personne
 * si personne ne s'en occupait encore.
 */
export async function sendFromInbox(
  me: InboxIdentity,
  conversationId: string,
  payload: InboxSendPayload,
): Promise<ThreadMessageDto | null> {
  const admin = createAdminClient()
  const { data: conv } = await admin
    .from('wa_conversations')
    .select('id, chat_id, assigned_to')
    .eq('id', conversationId)
    .maybeSingle()
  if (!conv) throw new InboxSendError('Conversation introuvable')

  // Recommandation WAHA anti-blocage : « vu » avant de répondre.
  await markChatSeen(conv.chat_id)

  let envoyer: (chatId: string) => Promise<unknown>
  if (payload.kind === 'text') {
    const text = payload.text.trim()
    if (!text) throw new InboxSendError('Message vide')
    if (text.length > MAX_TEXT_LENGTH) throw new InboxSendError('Message trop long (4096 caractères max)')
    envoyer = (chatId) => sendTextWithLinkPreview(chatId, text)
  } else {
    const file = await readLibraryFile(payload.libraryId)
    if (!file) throw new InboxSendError('Fichier introuvable dans la médiathèque')
    if (file.bytes.length > WHATSAPP_MAX_BYTES) throw new InboxSendError('Fichier trop volumineux pour WhatsApp (16 Mo max)')
    const media = { mimetype: file.mime, filename: file.filename, base64: Buffer.from(file.bytes).toString('base64') }
    const legende = (payload.caption ?? file.caption ?? '').trim().slice(0, 1000) || undefined
    envoyer = (chatId) => sendMediaToChat(chatId, mediaKindForMime(file.mime), media, legende)
  }

  const { raw } = await envoyerAvecRepli(conv, envoyer)

  const messageId = await recordSentMessage(raw, me)

  // Première personne qui répond = responsable (sans bouton à cliquer avant).
  if (!conv.assigned_to) {
    await admin
      .from('wa_conversations')
      .update({ assigned_to: me.id, assigned_name: me.name, assigned_at: new Date().toISOString() })
      .eq('id', conv.id)
      .is('assigned_to', null)
  }

  if (!messageId) return null
  const { data: row } = await admin.from('wa_messages').select('*').eq('id', messageId).maybeSingle()
  return row ? toThreadMessage(row) : null
}
