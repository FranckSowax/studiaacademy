// ============================================
// Copilote — dossier de la conversation : étape et preuves (pur)
// ============================================
// L'étape est choisie par un humain ; le code vérifie la donnée minimale
// (pipeline.ts) et propose l'étape la plus avancée que les faits prouvent.
// Rien ne change d'étape tout seul.

import {
  checkTransition,
  LOST,
  PIPELINES,
  pipelineForIntent,
  stageLabel,
  stagesOf,
  suggestedStage,
  type PipelineId,
  type StageEvidence,
} from './pipeline'
import type { CopilotIntent } from './taxonomy'

export interface DossierFacts {
  intent: CopilotIntent
  /** Information connue (détectée sûre, corrigée ou confirmée) d'après le panneau. */
  known: (kind: 'criterion' | 'fact', key: string) => boolean
  /** Un panier ou une sélection d'offres est réellement parti. */
  offerSent: boolean
  /** Statuts des inscriptions trouvées pour ce numéro. */
  inscriptionStatuses: string[]
  /** Conversation reliée à un dossier entreprise. */
  companyLinked: boolean
}

/**
 * Preuves vérifiables par le code, une par condition d'étape.
 *
 * @example
 * stageEvidence({ intent: 'payment', known: () => false, offerSent: false, inscriptionStatuses: ['payee'], companyLinked: false }).enrollmentPaid // true
 */
export function stageEvidence(f: DossierFacts): StageEvidence {
  return {
    intentKnown: f.intent !== 'uncertain' && f.intent !== 'first_contact',
    offerKnown: f.known('criterion', 'offerName'),
    needKnown: f.known('criterion', 'format') && f.known('criterion', 'theme'),
    offerSent: f.offerSent,
    enrollmentPending: f.inscriptionStatuses.includes('en_attente_paiement'),
    enrollmentPaid: f.inscriptionStatuses.includes('payee'),
    companyQualified: f.known('fact', 'organization') && f.known('criterion', 'participants') && f.known('criterion', 'theme'),
    companyLinked: f.companyLinked,
  }
}

export const EVIDENCE_LABELS: Record<keyof StageEvidence, string> = {
  intentKnown: 'Intention connue',
  offerKnown: 'Offre précise identifiée',
  needKnown: 'Format et thème connus',
  offerSent: 'Sélection ou panier envoyé',
  enrollmentPending: 'Inscription en attente de paiement',
  enrollmentPaid: 'Inscription payée',
  companyQualified: 'Structure, effectif et thème connus',
  companyLinked: 'Reliée à un dossier entreprise',
}

export interface StageOption {
  key: string
  label: string
  allowed: boolean
  /** Raison du refus, vide si permis. */
  reason: string
}

export interface DossierStage {
  pipeline: PipelineId
  pipelineLabel: string
  /** Étape choisie par un humain, null si aucune. */
  stage: string | null
  stageLabel: string | null
  stageAt: string | null
  lostReason: string | null
  lostReasonLabel: string | null
  /** Étape la plus avancée que les faits prouvent (jamais « perdu »). */
  suggested: string
  suggestedLabel: string
  /** Vrai quand la proposition diffère de l'étape choisie (ou qu'aucune n'est choisie). */
  suggestionDiffers: boolean
  options: Record<PipelineId, StageOption[]>
  lostReasons: Record<PipelineId, { key: string; label: string }[]>
  evidence: { key: keyof StageEvidence; label: string; ok: boolean }[]
}

function isPipeline(v: unknown): v is PipelineId {
  return v === 'individual' || v === 'company'
}

/**
 * Vue du dossier : étape retenue, proposition, et pour chaque étape des deux
 * parcours si elle est permise (sinon pourquoi).
 */
export function dossierStage(input: {
  stored: { pipeline: unknown; stage: unknown; stageAt: unknown; lostReason: unknown }
  intent: CopilotIntent
  evidence: StageEvidence
}): DossierStage {
  const { stored, evidence } = input
  const storedPipeline = isPipeline(stored.pipeline) ? stored.pipeline : null
  const pipeline = storedPipeline && typeof stored.stage === 'string' ? storedPipeline : pipelineForIntent(input.intent)

  // Une étape stockée qui n'existe plus dans le parcours est ignorée (affichée « aucune »).
  const rawStage = typeof stored.stage === 'string' ? stored.stage : null
  const stage = rawStage && (rawStage === LOST || stagesOf(pipeline).includes(rawStage)) ? rawStage : null
  const lostReason = stage === LOST && typeof stored.lostReason === 'string' ? stored.lostReason : null
  const suggested = suggestedStage(pipeline, evidence)

  const optionsFor = (p: PipelineId): StageOption[] =>
    stagesOf(p).map((key) => {
      const r = checkTransition({ pipeline: p, to: key, evidence })
      return { key, label: stageLabel(p, key), allowed: r.ok, reason: r.ok ? '' : r.reason }
    })
  const lostFor = (p: PipelineId) => Object.entries(PIPELINES[p].lostReasons).map(([key, label]) => ({ key, label }))

  return {
    pipeline,
    pipelineLabel: PIPELINES[pipeline].label,
    stage,
    stageLabel: stage ? stageLabel(pipeline, stage) : null,
    stageAt: stage && typeof stored.stageAt === 'string' ? stored.stageAt : null,
    lostReason,
    lostReasonLabel: lostReason ? (PIPELINES[pipeline].lostReasons[lostReason] ?? lostReason) : null,
    suggested,
    suggestedLabel: stageLabel(pipeline, suggested),
    // WHY: un dossier « perdu » n'est pas contredit par la proposition ; le rouvrir reste un choix humain.
    suggestionDiffers: stage !== LOST && stage !== suggested,
    options: { individual: optionsFor('individual'), company: optionsFor('company') },
    lostReasons: { individual: lostFor('individual'), company: lostFor('company') },
    evidence: (Object.keys(EVIDENCE_LABELS) as (keyof StageEvidence)[])
      .filter((k) => (pipeline === 'company' ? k.startsWith('company') || k === 'intentKnown' : !k.startsWith('company')))
      .map((k) => ({ key: k, label: EVIDENCE_LABELS[k], ok: evidence[k] })),
  }
}
