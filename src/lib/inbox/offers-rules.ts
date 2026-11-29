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
  /** Événement : date de début (ISO). */
  date: string | null
  place: string | null
  duration: string | null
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

export interface SelectionMessages {
  intro: string
  cards: { offer: Offer; text: string }[]
  /** Récapitulatif chiffré, seulement à partir de deux offres. */
  recap: string | null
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
  const recap =
    input.offers.length < 2
      ? null
      : [
          '🧾 *Récapitulatif*',
          ...input.offers.map((o) => `• ${o.title} : ${offerPrice(o)}`),
          `*Total : ${selectionTotal(input.offers) > 0 ? formatMoney(selectionTotal(input.offers)) : 'Gratuit'}*`,
          '',
          'Pour vous inscrire, ouvrez le lien de chaque fiche ci-dessus. Une question ? Répondez simplement à ce message.',
        ].join('\n')
  return { intro, cards, recap }
}
