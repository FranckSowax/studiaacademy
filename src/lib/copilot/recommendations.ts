// ============================================
// Copilote — recommandations : critères du panneau × catalogue (serveur)
// ============================================
// Les critères viennent de la fusion analyse + corrections de l'équipe ; le
// catalogue de loadOffers (formations publiées, événements publiés à venir).
// Le texte de présentation est composé par le système à partir de la base
// (offerPresentation) : prix et lien n'y viennent jamais du modèle.

import { loadOffers } from '@/lib/inbox/offers'
import { offerDate, offerPresentation, offerPrice, type Offer } from '@/lib/inbox/offers-rules'
import { createAdminClient } from '@/lib/supabase/admin'
import { EMPTY_CRITERIA, normalizeCriterion, isCriterionKey, type Criteria } from './criteria'
import { getCopilotPanel } from './panel-state'
import { RANKING_RULES, rankOffers } from './recommend'
import { INTENTS } from './taxonomy'

type Db = ReturnType<typeof createAdminClient>

export interface RecommendationView {
  key: string
  title: string
  groupLabel: string
  priceLabel: string
  dateLabel: string | null
  place: string | null
  url: string
  score: number
  matched: { label: string; weight: number }[]
  gaps: string[]
  freshness: string
  /** Fiche WhatsApp composée par le système, à placer dans la zone de réponse. */
  presentation: string
}

export type RecommendationsResult =
  | { status: 'ok'; items: RecommendationView[]; rules: { label: string; weight: number }[] }
  | { status: 'skipped'; message: string }

const GROUP_LABEL: Record<Offer['group'], string> = {
  formation: 'Formation en ligne',
  metier: 'Upgrade Métier (en ligne)',
  evenement: 'Événement en présentiel',
}

/**
 * Trois offres au plus pour une conversation, avec critères remplis, écarts
 * et fraîcheur. Rien sans intention d'achat ni critère connu.
 */
export async function getRecommendations(
  conversationId: string,
  deps: { db?: Db; offers?: () => Promise<Offer[]>; now?: Date } = {},
): Promise<RecommendationsResult> {
  const db = deps.db ?? createAdminClient()
  const panel = await getCopilotPanel(conversationId, { db })
  if (!panel.enabled) return { status: 'skipped', message: 'Le copilote est coupé dans les réglages.' }
  if (!INTENTS[panel.intent].catalog) {
    return { status: 'skipped', message: 'Pas de recommandation pour cette intention : utilisez l’exploration libre si besoin.' }
  }

  // Critères tenus pour connus : détectés, corrigés ou confirmés (jamais incertains ni effacés).
  const criteria: Criteria = { ...EMPTY_CRITERIA }
  for (const f of panel.criteria) {
    if (f.value === null || !isCriterionKey(f.key)) continue
    if (f.state !== 'detected' && f.state !== 'corrected' && f.state !== 'confirmed') continue
    ;(criteria as unknown as Record<string, unknown>)[f.key] = normalizeCriterion(f.key, f.value)
  }
  if (Object.values(criteria).every((v) => v === null)) {
    return { status: 'skipped', message: 'Aucun critère connu : posez d’abord la question de qualification.' }
  }

  const offers = await (deps.offers ?? loadOffers)()
  const items = rankOffers(offers, criteria, deps.now ?? new Date()).map((r) => ({
    key: r.offer.key,
    title: r.offer.title,
    groupLabel: GROUP_LABEL[r.offer.group],
    priceLabel: offerPrice(r.offer),
    dateLabel: offerDate(r.offer.date),
    place: r.offer.place,
    url: r.offer.url,
    score: r.score,
    matched: r.matched.map((m) => ({ label: m.label, weight: m.weight })),
    gaps: r.gaps,
    freshness: r.freshness,
    presentation: offerPresentation(r.offer),
  }))
  return { status: 'ok', items, rules: RANKING_RULES.map((r) => ({ label: r.label, weight: r.weight })) }
}
