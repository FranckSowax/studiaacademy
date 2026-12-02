// ============================================
// Offres proposables depuis la messagerie (pur — partagé serveur / interface)
// ============================================
// Formations en ligne, collection « Upgrade Métier » et événements à venir.
// Les textes envoyés sont toujours reconstruits côté serveur à partir de la
// base : ni titre ni prix ne viennent du navigateur.

import { formatMoney, getAppConfig } from '@/lib/config/app-config'

export type OfferGroup = 'formation' | 'metier' | 'evenement'
export type OfferSource = 'formation' | 'evenement'

export interface Offer {
  /** Identifiant d'échange : « formation:<uuid> » ou « evenement:<uuid> ». */
  key: string
  source: OfferSource
  id: string
  group: OfferGroup
  title: string
  subtitle: string | null
  /** Prix en FCFA ; 0 = gratuit. */
  price: number
  cover: string | null
  /** Page publique où le client s'inscrit. */
  url: string
  /** Référence publique dans le lien du panier : slug de la formation ou identifiant de l'événement. */
  ref: string
  /** Événement : date de début (ISO). */
  date: string | null
  place: string | null
  duration: string | null
  /** Rubrique de la formation (formations.categorie) ; sert aux catégories de la diffusion. */
  category?: string | null
}

export const OFFER_GROUPS: { group: OfferGroup; label: string }[] = [
  { group: 'formation', label: 'Formations en ligne' },
  { group: 'metier', label: 'Upgrade Métier' },
  { group: 'evenement', label: 'Événements' },
]

export const MAX_SELECTION = 5
export const MAX_INTRO = 500
const KEY_RE = /^(formation|evenement):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/** Décompose une clé d'offre ; null si elle est mal formée. */
export function parseOfferKey(key: unknown): { source: OfferSource; id: string } | null {
  const m = typeof key === 'string' ? KEY_RE.exec(key) : null
  return m ? { source: m[1].toLowerCase() as OfferSource, id: m[2].toLowerCase() } : null
}

export function offerPrice(offer: Pick<Offer, 'price'>): string {
  return offer.price > 0 ? formatMoney(offer.price) : 'Gratuit'
}

/** Date d'un événement, lisible, dans la langue et le fuseau configurés. */
export function offerDate(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const { locale, timezone } = getAppConfig().country
  return date.toLocaleDateString(locale, { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

const KIND_LINE: Record<OfferGroup, string> = {
  formation: '🖥️ Formation en ligne, à votre rythme',
  metier: '💼 Upgrade Métier — formation en ligne par secteur',
  evenement: '🎟️ Événement en présentiel',
}

/** Fiche WhatsApp d'une offre (aussi légende de sa cover). */
export function offerCard(offer: Offer): string {
  return [
    `*${offer.title}*`,
    offer.subtitle,
    KIND_LINE[offer.group],
    offer.group !== 'evenement' && offer.duration ? `⏱️ ${offer.duration}` : null,
    offerDate(offer.date) ? `📅 ${offerDate(offer.date)}` : null,
    offer.place ? `📍 ${offer.place}` : null,
    `💰 ${offerPrice(offer)}`,
    `👉 ${offer.group === 'evenement' ? 'Réserver' : 'S’inscrire'} : ${offer.url}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Texte de présentation inséré dans le brouillon (relu avant envoi). */
export function offerPresentation(offer: Offer, firstName?: string | null): string {
  const bonjour = firstName?.trim() ? `Bonjour ${firstName.trim()} 👋\n` : ''
  return `${bonjour}Je vous propose ceci :\n\n${offerCard(offer)}`
}

/** Nombre maximal d'offres dans un lien de panier. */
export const MAX_CART_REFS = MAX_SELECTION
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Adresse du panier du client : une page du site qui reprend sa sélection.
 * Elle ne porte que des références publiques (slugs, identifiants
 * d'événements), jamais de nom, de numéro ni de prix.
 */
export function cartUrl(offers: Pick<Offer, 'source' | 'ref'>[]): string {
  const f = offers.filter((o) => o.source === 'formation').map((o) => o.ref)
  const e = offers.filter((o) => o.source === 'evenement').map((o) => o.ref)
  const params = new URLSearchParams()
  if (f.length) params.set('f', f.join(','))
  if (e.length) params.set('e', e.join(','))
  return `${getAppConfig().brand.siteUrl}/panier?${params.toString().replace(/%2C/g, ',')}`
}

/** Lit les références d'un lien de panier ; ignore ce qui est mal formé, borne le nombre. */
export function parseCartRefs(params: { f?: unknown; e?: unknown }): { formations: string[]; evenements: string[] } {
  const liste = (v: unknown, re: RegExp) =>
    [...new Set((typeof v === 'string' ? v : '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => re.test(x)))]
  const formations = liste(params.f, SLUG_RE).slice(0, MAX_CART_REFS)
  const evenements = liste(params.e, UUID_RE).slice(0, Math.max(0, MAX_CART_REFS - formations.length))
  return { formations, evenements }
}

export interface SelectionMessages {
  intro: string
  cards: { offer: Offer; text: string }[]
  /** Récapitulatif chiffré, avec le lien du panier du client. */
  recap: string
}

/** Total d'une sélection. */
export function selectionTotal(offers: Pick<Offer, 'price'>[]): number {
  return offers.reduce((sum, o) => sum + Math.max(0, o.price), 0)
}

/**
 * Messages d'une sélection, dans l'ordre d'envoi : accueil, une fiche par
 * offre, puis le récapitulatif.
 *
 * @example
 * selectionMessages({ firstName: 'Marie', offers }) // { intro, cards, recap }
 */
export function selectionMessages(input: { firstName?: string | null; offers: Offer[]; intro?: string | null }): SelectionMessages {
  const { brand } = getAppConfig()
  const prenom = input.firstName?.trim()
  const intro =
    input.intro?.trim().slice(0, MAX_INTRO) ||
    `Bonjour${prenom ? ` ${prenom}` : ''} 👋\nVoici la sélection ${brand.name} préparée pour vous :`
  const cards = input.offers.map((offer) => ({ offer, text: offerCard(offer) }))
  const recap = [
    '🛒 *Votre panier*',
    ...input.offers.map((o) => `• ${o.title} : ${offerPrice(o)}`),
    `*Total : ${selectionTotal(input.offers) > 0 ? formatMoney(selectionTotal(input.offers)) : 'Gratuit'}*`,
    '',
    `👉 Ouvrez votre panier pour vous inscrire : ${cartUrl(input.offers)}`,
    '',
    'Une question ? Répondez simplement à ce message.',
  ].join('\n')
  return { intro, cards, recap }
}
