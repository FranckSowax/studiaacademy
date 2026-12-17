// ============================================
// Copilote — qualification guidée (pur)
// ============================================
// Pour chaque intention : quelles informations sont requises, dans quel ordre,
// et quelle question poser pour la première qui manque. Cette question nourrit
// la stratégie « qualifier » des réponses suggérées. Source : profil §2.2.

import { CRITERIA_LABELS, type CriterionKey, type Format } from './criteria'
import { FACTS, type FactKey } from './facts'
import type { CopilotIntent } from './taxonomy'

export type Requirement =
  | { kind: 'criterion'; key: CriterionKey; question: string; onlyIfFormat?: Format }
  | { kind: 'fact'; key: FactKey; question: string }

const c = (key: CriterionKey, question: string, onlyIfFormat?: Format): Requirement => ({
  kind: 'criterion',
  key,
  question,
  ...(onlyIfFormat ? { onlyIfFormat } : {}),
})
const f = (key: FactKey, question: string): Requirement => ({ kind: 'fact', key, question })

/** Informations requises par intention, par ordre de priorité. */
export const REQUIREMENTS: Record<CopilotIntent, Requirement[]> = {
  explore_offer: [
    f('goal', 'Qu’aimeriez-vous savoir faire à la fin de la formation ?'),
    c('format', 'Préférez-vous vous former en ligne, à votre rythme, ou en présentiel ?'),
    c('theme', 'Quel domaine vous intéresse le plus ?'),
    c('budgetMax', 'Avez-vous un budget en tête pour cette formation ?'),
    c('period', 'À partir de quand seriez-vous disponible ?'),
  ],
  specific_offer: [
    c('offerName', 'Quelle formation vous intéresse exactement ?'),
    c('city', 'Dans quelle ville souhaitez-vous la suivre ?', 'in_person'),
    c('participants', 'Combien de personnes souhaitent s’inscrire ?'),
    c('period', 'À quelle période souhaitez-vous la suivre ?'),
  ],
  payment: [
    c('offerName', 'Pour quelle formation souhaitez-vous régler votre inscription ?'),
    f('payment_method', 'Par quel moyen de paiement préférez-vous régler ?'),
  ],
  company: [
    f('organization', 'Pour quelle structure souhaitez-vous organiser cette formation ?'),
    c('participants', 'Combien de personnes faudrait-il former ?'),
    c('theme', 'Sur quels sujets voulez-vous faire progresser l’équipe ?'),
    f('decision_role', 'Êtes-vous la personne qui valide ce projet de formation ?'),
    f('deadline', 'Pour quand aimeriez-vous que l’équipe soit formée ?'),
  ],
  off_catalog: [
    c('theme', 'Quel sujet précis recherchez-vous ?'),
    c('format', 'Plutôt en ligne ou en présentiel ?'),
    c('period', 'Pour quelle période en auriez-vous besoin ?'),
  ],
  learner_support: [c('offerName', 'Quelle formation suivez-vous chez nous ?')],
  complaint: [],
  partnership: [f('organization', 'Pouvez-vous nous présenter votre structure ?')],
  first_contact: [],
  uncertain: [],
}

export interface QualificationInput {
  intent: CopilotIntent
  /** Format retenu (pour les exigences conditionnelles, comme la ville en présentiel). */
  format: Format | null
  /** Vrai si l'information est connue (fusion analyse + corrections, voir fields.isKnown). */
  isKnown: (kind: Requirement['kind'], key: string) => boolean
}

export interface QualificationStatus {
  required: (Requirement & { label: string; known: boolean })[]
  missing: Requirement[]
  /** Première information manquante, ou null si la qualification est complète. */
  next: Requirement | null
  /** Part des informations requises connues, de 0 à 1 (1 si rien n'est requis). */
  completeness: number
}

/**
 * État de la qualification d'une conversation.
 *
 * @example
 * qualificationStatus({ intent: 'company', format: null, isKnown: () => false }).next?.key
 * // 'organization'
 */
export function qualificationStatus(input: QualificationInput): QualificationStatus {
  const applicable = REQUIREMENTS[input.intent].filter(
    (r) => r.kind !== 'criterion' || !r.onlyIfFormat || r.onlyIfFormat === input.format,
  )
  const required = applicable.map((r) => ({
    ...r,
    label: r.kind === 'criterion' ? CRITERIA_LABELS[r.key] : FACTS[r.key].label,
    known: input.isKnown(r.kind, r.key),
  }))
  const missing = applicable.filter((_, i) => !required[i].known)
  return {
    required,
    missing,
    next: missing[0] ?? null,
    completeness: applicable.length === 0 ? 1 : (applicable.length - missing.length) / applicable.length,
  }
}
