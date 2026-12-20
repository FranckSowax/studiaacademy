// ============================================
// Copilote — score d'opportunité expliqué (pur)
// ============================================
// Huit règles visibles, somme 100 (profil §2.4). Une règle sans objet pour
// l'intention est retirée du calcul : elle ne pénalise pas. Le score classe
// et explique ; il ne déclenche jamais rien et n'appelle aucun modèle.

import { LOST } from './pipeline'
import type { CopilotIntent } from './taxonomy'

export const ACTIVE_HOURS = 48

export interface ScoreInput {
  intent: CopilotIntent
  known: (kind: 'criterion' | 'fact', key: string) => boolean
  offerSent: boolean
  enrollmentPending: boolean
  enrollmentPaid: boolean
  lastInboundAt: string | null
  /** Étape choisie par l'équipe, null si aucune. */
  stage: string | null
  now: Date
}

interface Rule {
  key: string
  label: string
  weight: number
  /** Intentions pour lesquelles la règle n'a pas d'objet. */
  notFor: CopilotIntent[]
  met: (i: ScoreInput) => boolean
}

export const SCORE_RULES: Rule[] = [
  {
    key: 'intent',
    label: 'Intention explicite',
    weight: 20,
    notFor: [],
    met: (i) => i.intent !== 'uncertain' && i.intent !== 'first_contact',
  },
  {
    key: 'offer',
    label: 'Offre précise identifiée',
    weight: 15,
    notFor: ['company', 'off_catalog'],
    met: (i) => i.known('criterion', 'offerName'),
  },
  {
    key: 'format',
    label: 'Format connu',
    weight: 10,
    notFor: ['company', 'payment'],
    met: (i) => i.known('criterion', 'format'),
  },
  {
    key: 'period',
    label: 'Période ou échéance connue',
    weight: 10,
    notFor: ['payment'],
    met: (i) => i.known('criterion', 'period') || i.known('fact', 'deadline'),
  },
  {
    key: 'budget',
    label: 'Budget ou financeur connu',
    weight: 15,
    notFor: ['payment'],
    met: (i) => i.known('criterion', 'budgetMax') || i.known('fact', 'payer'),
  },
  {
    key: 'active',
    label: `Client actif depuis moins de ${ACTIVE_HOURS} h`,
    weight: 10,
    notFor: [],
    met: (i) => i.lastInboundAt !== null && i.now.getTime() - new Date(i.lastInboundAt).getTime() < ACTIVE_HOURS * 3600_000,
  },
  {
    key: 'offer_sent',
    label: 'Sélection ou panier envoyé',
    weight: 10,
    notFor: ['company', 'off_catalog'],
    met: (i) => i.offerSent,
  },
  {
    key: 'enrollment',
    label: 'Inscription en attente de paiement',
    weight: 10,
    notFor: ['company', 'off_catalog'],
    met: (i) => i.enrollmentPending,
  },
]

export const SCORE_LEVELS = { high: 'Forte', medium: 'Moyenne', low: 'Faible' } as const
export type ScoreLevel = keyof typeof SCORE_LEVELS

export type OpportunityScore =
  | { applicable: false; reason: string }
  | {
      applicable: true
      score: number
      level: ScoreLevel
      levelLabel: string
      rules: { key: string; label: string; weight: number; met: boolean }[]
    }

/** Intentions où il n'y a rien à vendre : un score y serait trompeur. */
const NO_SALE: Partial<Record<CopilotIntent, string>> = {
  complaint: 'réclamation : pas de score commercial',
  partnership: 'partenariat : pas de score commercial',
  learner_support: 'déjà client : c’est un suivi, pas une vente',
}

/**
 * Score sur 100, ramené aux seules règles applicables à l'intention.
 *
 * @example
 * // Paiement, offre connue et client actif : (20 + 15 + 10) / 65 → 69
 * opportunityScore({ intent: 'payment', known: (k, key) => key === 'offerName', offerSent: false, enrollmentPending: false,
 *   enrollmentPaid: false, lastInboundAt: now.toISOString(), stage: null, now })
 */
export function opportunityScore(input: ScoreInput): OpportunityScore {
  if (input.stage === LOST) return { applicable: false, reason: 'dossier perdu' }
  const noSale = NO_SALE[input.intent]
  if (noSale) return { applicable: false, reason: noSale }
  if (input.enrollmentPaid) return { applicable: false, reason: 'inscription déjà payée' }

  const rules = SCORE_RULES.filter((r) => !r.notFor.includes(input.intent)).map((r) => ({
    key: r.key,
    label: r.label,
    weight: r.weight,
    met: r.met(input),
  }))
  const total = rules.reduce((sum, r) => sum + r.weight, 0)
  const earned = rules.reduce((sum, r) => sum + (r.met ? r.weight : 0), 0)
  const score = Math.round((earned / total) * 100)
  const level: ScoreLevel = score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low'
  return { applicable: true, score, level, levelLabel: SCORE_LEVELS[level], rules }
}
