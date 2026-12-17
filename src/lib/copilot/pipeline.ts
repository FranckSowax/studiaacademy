// ============================================
// Copilote — pipelines et règles d'étape (pur)
// ============================================
// Chaque étape a une donnée minimale vérifiable par le code. Sans elle, le
// changement d'étape est refusé avec la raison. Le pipeline particulier
// reprend les clés de la qualification v1 (PURCHASE_STAGES), déjà copiées
// dans wa_conversations.purchase_stage. Source : profil §2 et §2.3.

import type { CopilotIntent } from './taxonomy'

export type PipelineId = 'individual' | 'company'

export interface StageEvidence {
  /** L'intention retenue n'est ni « incertaine » ni « prise de contact ». */
  intentKnown: boolean
  /** Une offre précise est identifiée (critère offerName connu). */
  offerKnown: boolean
  /** Format et thème connus : le besoin est cerné sans offre précise. */
  needKnown: boolean
  /** Un panier ou une sélection est parti chez le client. */
  offerSent: boolean
  /** Inscription en attente de paiement pour ce numéro (fia_inscriptions). */
  enrollmentPending: boolean
  /** Inscription payée pour ce numéro. */
  enrollmentPaid: boolean
  /** Structure, nombre de personnes et thème connus. */
  companyQualified: boolean
  /** Conversation reliée à un dossier entreprise de l'admin. */
  companyLinked: boolean
}

interface StageDef {
  label: string
  /** Condition minimale ; null = toujours possible. */
  requires: ((e: StageEvidence) => boolean) | null
  /** Raison affichée quand la condition manque. */
  missing: string
}

const NOT_LINKED = 'la conversation n’est reliée à aucun dossier entreprise'

export const PIPELINES: Record<PipelineId, { label: string; stages: Record<string, StageDef>; lostReasons: Record<string, string> }> = {
  individual: {
    label: 'Particulier',
    stages: {
      discovery: { label: 'Découverte', requires: null, missing: '' },
      interested: { label: 'Intéressé', requires: (e) => e.intentKnown, missing: 'l’intention du contact n’est pas encore connue' },
      considering: {
        label: 'En réflexion',
        requires: (e) => e.offerKnown || e.needKnown || e.offerSent,
        missing: 'ni offre précise, ni format et thème connus',
      },
      ready_to_buy: { label: 'Prêt à acheter', requires: (e) => e.offerKnown || e.offerSent, missing: 'aucune offre précise identifiée ni envoyée' },
      checkout: {
        label: 'Inscrit, paiement en attente',
        requires: (e) => e.enrollmentPending || e.enrollmentPaid,
        missing: 'aucune inscription trouvée pour ce numéro',
      },
      customer: { label: 'Client (payé)', requires: (e) => e.enrollmentPaid, missing: 'aucune inscription payée pour ce numéro' },
    },
    lostReasons: {
      price: 'Prix',
      schedule: 'Dates ou horaires',
      no_answer: 'Plus de réponse',
      not_interested: 'Plus intéressé',
      elsewhere: 'Formé ailleurs',
      other: 'Autre',
    },
  },
  company: {
    label: 'Entreprise',
    stages: {
      contact: { label: 'Contact', requires: null, missing: '' },
      qualified: {
        label: 'Besoin qualifié',
        requires: (e) => e.companyQualified,
        missing: 'structure, nombre de personnes et thème doivent être connus',
      },
      dossier_open: { label: 'Dossier ouvert', requires: (e) => e.companyLinked, missing: NOT_LINKED },
      proposal_sent: { label: 'Proposition ou devis envoyé', requires: (e) => e.companyLinked, missing: NOT_LINKED },
      won: { label: 'Accepté', requires: (e) => e.companyLinked, missing: NOT_LINKED },
      delivered: { label: 'Formation réalisée', requires: (e) => e.companyLinked, missing: NOT_LINKED },
    },
    lostReasons: {
      budget: 'Budget',
      schedule: 'Calendrier',
      competitor: 'Concurrent retenu',
      no_follow_up: 'Sans suite',
      other: 'Autre',
    },
  },
}

export const LOST = 'lost'

/** Pipeline d'une conversation selon son intention retenue. */
export function pipelineForIntent(intent: CopilotIntent): PipelineId {
  return intent === 'company' ? 'company' : 'individual'
}

/** Étapes d'un pipeline, dans l'ordre (sans « perdu »). */
export function stagesOf(pipeline: PipelineId): string[] {
  return Object.keys(PIPELINES[pipeline].stages)
}

export function stageLabel(pipeline: PipelineId, stage: string): string {
  if (stage === LOST) return 'Perdu'
  return PIPELINES[pipeline].stages[stage]?.label ?? stage
}

export type TransitionResult = { ok: true } | { ok: false; reason: string }

/**
 * Vérifie un changement d'étape demandé par un collaborateur.
 * - « Perdu » exige un motif de la liste du pipeline.
 * - Toute autre étape exige sa donnée minimale.
 * - Un client qui a payé ne redescend pas sous « Client » (pipeline particulier).
 * Quitter « perdu » est une réouverture : elle obéit aux mêmes règles.
 *
 * @example
 * checkTransition({ pipeline: 'individual', to: 'customer', evidence })
 * // { ok: false, reason: 'aucune inscription payée pour ce numéro' }
 */
export function checkTransition(input: {
  pipeline: PipelineId
  to: string
  evidence: StageEvidence
  lostReason?: string | null
}): TransitionResult {
  const def = PIPELINES[input.pipeline]
  if (input.to === LOST) {
    return input.lostReason && Object.prototype.hasOwnProperty.call(def.lostReasons, input.lostReason)
      ? { ok: true }
      : { ok: false, reason: 'choisissez un motif de perte' }
  }
  if (!Object.prototype.hasOwnProperty.call(def.stages, input.to)) return { ok: false, reason: 'étape inconnue' }
  const stage = def.stages[input.to]
  if (stage.requires && !stage.requires(input.evidence)) return { ok: false, reason: stage.missing }
  if (input.pipeline === 'individual' && input.evidence.enrollmentPaid && input.to !== 'customer') {
    return { ok: false, reason: 'ce contact a déjà payé une inscription' }
  }
  return { ok: true }
}

/**
 * Étape la plus avancée que les faits prouvent, pour proposer une étape
 * quand aucun humain n'en a choisi (jamais « perdu »).
 *
 * @example
 * suggestedStage('individual', { ...noEvidence, enrollmentPending: true }) // 'checkout'
 */
export function suggestedStage(pipeline: PipelineId, evidence: StageEvidence): string {
  let best = stagesOf(pipeline)[0]
  for (const s of stagesOf(pipeline)) {
    const req = PIPELINES[pipeline].stages[s].requires
    if (req === null || req(evidence)) best = s
  }
  return best
}
