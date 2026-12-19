// ============================================
// Copilote — recommandations du catalogue (pur)
// ============================================
// Classement explicable : un filtre strict (le format), puis une somme de
// règles visibles et pondérées. Pour chaque offre : les critères remplis,
// les écarts, et la fraîcheur. Le code classe ; il ne rédige rien.

import type { Offer, OfferGroup } from '@/lib/inbox/offers-rules'
import type { Criteria } from './criteria'

/** Règles du classement, affichées telles quelles à l'écran. */
export const RANKING_RULES = [
  { key: 'offerName', label: 'Offre demandée', weight: 40 },
  { key: 'theme', label: 'Thème', weight: 25 },
  { key: 'sector', label: 'Secteur métier', weight: 10 },
  { key: 'budgetMax', label: 'Dans le budget', weight: 10 },
  { key: 'period', label: 'Période', weight: 10 },
  { key: 'city', label: 'Ville', weight: 5 },
] as const

export type RuleKey = (typeof RANKING_RULES)[number]['key']

export const MAX_RECOMMENDATIONS = 3

/** Règles qui portent sur le sujet de la formation (les autres ne font qu'affiner). */
const SUBJECT_RULES: RuleKey[] = ['offerName', 'theme', 'sector']

/** Groupes d'offres compatibles avec chaque format (filtre strict). */
const FORMAT_GROUPS: Record<'online' | 'in_person', OfferGroup[]> = {
  online: ['formation', 'metier'],
  in_person: ['evenement'],
}

export interface Recommendation {
  offer: Offer
  score: number
  matched: { key: RuleKey; label: string; weight: number }[]
  /** Critères connus que l'offre ne remplit pas, en mots. */
  gaps: string[]
  /** Fraîcheur : d'où vient la garantie que l'offre est encore valable. */
  freshness: string
}

/** Expressions ramenées à un seul mot avant comparaison. */
const SYNONYMS: [RegExp, string][] = [[/\bintelligence artificielle\b/g, 'ia']]

/** Minuscules, sans accents ni ponctuation, synonymes ramenés : pour comparer des mots. */
export function normalizeWords(text: string): string {
  let t = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  for (const [re, to] of SYNONYMS) t = t.replace(re, to)
  return t
}

const STOP = new Set(['de', 'la', 'le', 'les', 'des', 'du', 'et', 'en', 'a', 'au', 'aux', 'pour', 'formation', 'formations', 'un', 'une'])

/** Mots porteurs de sens d'un texte (3 lettres au moins ou « ia », hors mots vides). */
function words(text: string): string[] {
  return normalizeWords(text)
    .split(' ')
    .filter((w) => (w.length >= 3 || w === 'ia') && !STOP.has(w))
}

/**
 * Vrai si les mots de `needle` se retrouvent dans `haystack` : tous pour un
 * nom d'offre, au moins un pour un thème.
 */
function matches(needle: string, haystack: string, mode: 'all' | 'any'): boolean {
  const target = new Set(words(haystack))
  const wanted = words(needle)
  if (wanted.length === 0) return false
  return mode === 'all' ? wanted.every((w) => target.has(w)) : wanted.some((w) => target.has(w))
}

function offerText(o: Offer): string {
  return [o.title, o.subtitle, o.category].filter(Boolean).join(' ')
}

/**
 * Les trois offres les plus pertinentes pour des critères donnés.
 * - Le format connu filtre : en ligne → formations ; présentiel → événements.
 *   « En entreprise » ne filtre pas (l'offre entreprise vit dans l'admin).
 * - Les autres critères ajoutent leur poids s'ils sont remplis, sinon
 *   deviennent un écart affiché. Une offre sans aucune règle remplie n'est
 *   pas recommandée (l'exploration libre reste possible).
 *
 * @example
 * rankOffers(offers, { ...EMPTY_CRITERIA, theme: 'IA' }, new Date())[0].matched // [{ key: 'theme', … }]
 */
export function rankOffers(offers: readonly Offer[], criteria: Criteria, now: Date): Recommendation[] {
  const allowed = criteria.format === 'online' || criteria.format === 'in_person' ? FORMAT_GROUPS[criteria.format] : null
  const out: Recommendation[] = []

  for (const offer of offers) {
    if (allowed && !allowed.includes(offer.group)) continue
    // Fraîcheur : un événement passé n'est jamais proposé, même si la liste le contenait.
    if (offer.group === 'evenement' && (!offer.date || new Date(offer.date).getTime() < now.getTime())) continue

    const text = offerText(offer)
    const matched: Recommendation['matched'] = []
    const gaps: string[] = []
    const hit = (key: RuleKey) => {
      const rule = RANKING_RULES.find((r) => r.key === key)
      if (rule) matched.push({ key: rule.key, label: rule.label, weight: rule.weight })
    }

    if (criteria.offerName && matches(criteria.offerName, text, 'all')) hit('offerName')
    if (criteria.theme) {
      if (matches(criteria.theme, text, 'any')) hit('theme')
      else gaps.push(`thème « ${criteria.theme} » non trouvé`)
    }
    if (criteria.sector && matches(criteria.sector, text, 'any')) hit('sector')
    if (criteria.budgetMax !== null) {
      if (offer.price <= criteria.budgetMax) hit('budgetMax')
      else gaps.push('au-dessus du budget annoncé')
    }
    if (criteria.period && offer.group === 'evenement' && offer.date) {
      if (offer.date.slice(0, 7) === criteria.period) hit('period')
      else gaps.push('pas à la période souhaitée')
    }
    if (criteria.city && offer.group === 'evenement') {
      if (offer.place && matches(criteria.city, offer.place, 'any')) hit('city')
      else gaps.push(`pas à ${criteria.city}`)
    }

    // WHY: une offre qui ne remplit que le budget, la période ou la ville n'est
    // pas pertinente quand le sujet est connu (vu en test : Excel proposé à
    // quelqu'un qui cherche l'IA, parce qu'il entrait dans son budget).
    const subjectKnown = Boolean(criteria.offerName || criteria.theme || criteria.sector)
    const subjectHit = matched.some((m) => SUBJECT_RULES.includes(m.key))
    if (matched.length === 0 || (subjectKnown && !subjectHit)) continue
    out.push({
      offer,
      score: matched.reduce((s, m) => s + m.weight, 0),
      matched,
      gaps,
      freshness: offer.group === 'evenement' ? 'événement publié, à venir' : 'formation publiée au catalogue',
    })
  }

  return out
    .sort((a, b) => b.score - a.score || a.gaps.length - b.gaps.length || a.offer.title.localeCompare(b.offer.title))
    .slice(0, MAX_RECOMMENDATIONS)
}
