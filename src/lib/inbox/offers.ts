// ============================================
// Offres de la messagerie (serveur uniquement) : lecture du catalogue et
// envoi WhatsApp d'une sélection ou d'une cover.
// ============================================

import { getAppConfig } from '@/lib/config/app-config'
import { estFormationMetier } from '@/lib/formations/secteur-link'
import { createAdminClient } from '@/lib/supabase/admin'
import { markChatSeen, sendMediaToChat, sendTextToChat, WahaSendError } from '@/lib/whatsapp'
import type { ThreadMessageDto } from './dto'
import { toThreadMessage } from './dto'
import type { InboxIdentity } from './identity'
import { sniffMime } from './library'
import { MAX_SELECTION, parseOfferKey, selectionMessages, type Offer } from './offers-rules'
import { InboxSendError, recordSentMessage } from './send'

/** Pause entre deux messages : une rafale se fait limiter et devient illisible. */
const SEND_PAUSE_MS = 1500
const COVER_MAX_BYTES = 8 * 1024 * 1024
const COVER_TIMEOUT_MS = 15_000

type Row = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const amount = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0)

/** Formations publiées et événements publiés à venir, prêts à être proposés. */
export async function loadOffers(): Promise<Offer[]> {
  const { siteUrl } = getAppConfig().brand
  const admin = createAdminClient()
  const [{ data: formations, error }, { data: events, error: eventsError }] = await Promise.all([
    admin.from('formations').select('*').eq('is_published', true).order('ordre', { ascending: true }).limit(100),
    admin
      .from('presentiel_sessions')
      .select('*')
      .eq('is_published', true)
      .gte('date_debut', new Date().toISOString())
      .order('date_debut', { ascending: true })
      .limit(50),
  ])
  if (error || eventsError) throw new Error('offres indisponibles')

  const offers: Offer[] = ((formations ?? []) as Row[]).map((f) => ({
    key: `formation:${f.id}`,
    source: 'formation',
    id: String(f.id),
    group: estFormationMetier({ titre: String(f.titre), secteur_slug: text(f.secteur_slug), type_formation: text(f.type_formation), concours_id: text(f.concours_id) }) ? 'metier' : 'formation',
    title: String(f.titre),
    subtitle: text(f.sous_titre),
    price: amount(f.prix_fcfa),
    cover: text(f.cover_image),
    url: `${siteUrl}/formations/en-ligne/${encodeURIComponent(String(f.slug))}`,
    ref: String(f.slug),
    date: null,
    place: null,
    duration: text(f.duree_estimee),
    category: text(f.categorie),
  }))

  for (const e of (events ?? []) as Row[]) {
    offers.push({
      key: `evenement:${e.id}`,
      source: 'evenement',
      id: String(e.id),
      group: 'evenement',
      title: String(e.titre),
      subtitle: null,
      price: amount(e.prix_fcfa),
      cover: text(e.cover_image),
      url: `${siteUrl}/formations/presentiel`,
      ref: String(e.id),
      date: text(e.date_debut),
      place: [text(e.lieu), text(e.ville)].filter(Boolean).join(', ') || null,
      duration: null,
    })
  }
  return offers
}

/**
 * Adresse de cover que le serveur accepte de télécharger : chemin du site,
 * ou fichier https hébergé sur le site ou sur le stockage du projet.
 * WHY: le serveur ne doit pas aller chercher n'importe quelle adresse.
 */
export function coverUrlAllowed(cover: string | null): string | null {
  if (!cover) return null
  const { siteUrl } = getAppConfig().brand
  if (cover.startsWith('/') && !cover.startsWith('//')) return `${siteUrl}${cover}`
  try {
    const url = new URL(cover)
    if (url.protocol !== 'https:') return null
    const hosts = [siteUrl, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '']
      .map((u) => {
        try {
          return new URL(u).host
        } catch {
          return ''
        }
      })
      .filter(Boolean)
    return hosts.includes(url.host) ? url.toString() : null
  } catch {
    return null
  }
}

async function downloadCover(cover: string | null): Promise<{ mimetype: string; filename: string; base64: string } | null> {
  const url = coverUrlAllowed(cover)
  if (!url) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS), redirect: 'error' })
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length === 0 || bytes.length > COVER_MAX_BYTES) return null
    const mime = sniffMime(bytes)
    if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') return null
    return { mimetype: mime, filename: `cover.${mime.split('/')[1].replace('jpeg', 'jpg')}`, base64: Buffer.from(bytes).toString('base64') }
  } catch {
    return null
  }
}

export interface OffersSendResult {
  sent: number
  total: number
  /** Dernier message enregistré, pour l'afficher tout de suite dans le fil. */
  message: ThreadMessageDto | null
}

async function conversation(conversationId: string) {
  const admin = createAdminClient()
  const { data: conv } = await admin
    .from('wa_conversations')
    .select('id, chat_id, assigned_to')
    .eq('id', conversationId)
    .maybeSingle()
  if (!conv) throw new InboxSendError('Conversation introuvable')
  return { admin, conv }
}

async function finish(
  admin: ReturnType<typeof createAdminClient>,
  conv: Row,
  me: InboxIdentity,
  lastId: string | null,
  assign = true,
): Promise<ThreadMessageDto | null> {
  // Première personne qui répond = responsable, comme pour un envoi simple.
  // WHY: Jade n'en devient jamais responsable (assign = false) : la conversation reste à l'équipe.
  if (assign && !conv.assigned_to) {
    await admin
      .from('wa_conversations')
      .update({ assigned_to: me.id, assigned_name: me.name, assigned_at: new Date().toISOString() })
      .eq('id', conv.id)
      .is('assigned_to', null)
  }
  if (!lastId) return null
  const { data: row } = await admin.from('wa_messages').select('*').eq('id', lastId).maybeSingle()
  return row ? toThreadMessage(row) : null
}

const pause = () => new Promise((resolve) => setTimeout(resolve, SEND_PAUSE_MS))

/**
 * Envoie une sélection d'offres : accueil, une fiche par offre (avec sa cover
 * en image si demandé et disponible), puis le récapitulatif.
 * Les offres sont relues en base : seules leurs clés viennent du navigateur.
 */
export async function sendOffersFromInbox(
  me: InboxIdentity,
  conversationId: string,
  input: { keys: string[]; intro?: string | null; covers: boolean; firstName?: string | null; assign?: boolean },
): Promise<OffersSendResult> {
  const keys = [...new Set(input.keys)].filter((k) => parseOfferKey(k))
  if (keys.length === 0) throw new InboxSendError('Aucune offre sélectionnée')
  if (keys.length > MAX_SELECTION) throw new InboxSendError(`${MAX_SELECTION} offres au plus par envoi`)

  const catalogue = new Map((await loadOffers()).map((o) => [o.key, o]))
  const offers = keys.map((k) => catalogue.get(k)).filter((o): o is Offer => !!o)
  if (offers.length !== keys.length) throw new InboxSendError('Une offre n’est plus disponible. Actualisez la liste.')

  const { admin, conv } = await conversation(conversationId)
  const messages = selectionMessages({ firstName: input.firstName, offers, intro: input.intro })
  // Une seule offre sans mot d'accueil : la fiche suffit.
  const withIntro = offers.length > 1 || !!input.intro?.trim()
  const total = (withIntro ? 1 : 0) + messages.cards.length + 1

  await markChatSeen(conv.chat_id as string)
  let sent = 0
  let lastId: string | null = null
  const record = async (raw: unknown) => {
    sent++
    lastId = (await recordSentMessage(raw, me)) ?? lastId
  }

  try {
    if (withIntro) await record(await sendTextToChat(conv.chat_id as string, messages.intro))
    for (const card of messages.cards) {
      if (sent > 0) await pause()
      const cover = input.covers ? await downloadCover(card.offer.cover) : null
      let raw: unknown = null
      if (cover) {
        // Image refusée (format, taille) : la fiche part quand même, en texte.
        raw = await sendMediaToChat(conv.chat_id as string, 'image', cover, card.text).catch(() => null)
      }
      await record(raw ?? (await sendTextToChat(conv.chat_id as string, card.text)))
    }
    await pause()
    await record(await sendTextToChat(conv.chat_id as string, messages.recap))
  } catch (error) {
    // Envoi interrompu : on garde ce qui est parti, et on le dit.
    if (sent === 0) throw error
    await finish(admin, conv as Row, me, lastId, input.assign !== false)
    const detail = error instanceof WahaSendError ? error.message : 'envoi interrompu'
    throw new InboxSendError(`${sent} message${sent > 1 ? 's' : ''} sur ${total} envoyé${sent > 1 ? 's' : ''} (${detail}).`)
  }
  return { sent, total, message: await finish(admin, conv as Row, me, lastId, input.assign !== false) }
}

/** Longueur maximale d'une légende d'image ; au-delà, le texte part dans un second message. */
const CAPTION_MAX = 1000

/**
 * Envoie la cover d'une offre comme image, avec le texte en légende.
 * Avec `texteSeulSiBesoin`, le texte part quand même si l'offre n'a pas de
 * cover utilisable ou si WhatsApp refuse l'image : une proposition ne se
 * perd jamais pour une question d'image.
 */
export async function sendCoverFromInbox(
  me: InboxIdentity,
  conversationId: string,
  key: string,
  caption: string | null,
  texteSeulSiBesoin = false,
): Promise<OffersSendResult> {
  if (!parseOfferKey(key)) throw new InboxSendError('Offre inconnue')
  const offer = (await loadOffers()).find((o) => o.key === key)
  if (!offer) throw new InboxSendError('Cette offre n’est plus disponible.')
  const texte = caption?.trim() ?? ''
  if (texte.length > 4096) throw new InboxSendError('Message trop long (4096 caractères max)')
  const cover = await downloadCover(offer.cover)
  if (!cover && !(texteSeulSiBesoin && texte)) throw new InboxSendError('Cette offre n’a pas de cover utilisable.')

  const { admin, conv } = await conversation(conversationId)
  const chat = conv.chat_id as string
  await markChatSeen(chat)
  const legende = texte.length <= CAPTION_MAX ? texte : ''
  let sent = 0
  let lastId: string | null = null
  const record = async (raw: unknown) => {
    sent++
    lastId = (await recordSentMessage(raw, me)) ?? lastId
  }

  let image: unknown = null
  if (cover) {
    const envoi = sendMediaToChat(chat, 'image', cover, legende || undefined)
    image = texteSeulSiBesoin && texte ? await envoi.catch(() => null) : await envoi
    if (image) await record(image)
  }
  // Texte seul : pas d'image partie, ou texte trop long pour une légende.
  if (texte && (!image || !legende)) {
    if (image) await pause()
    await record(await sendTextToChat(chat, texte))
  }
  return { sent, total: sent, message: await finish(admin, conv as Row, me, lastId) }
}
