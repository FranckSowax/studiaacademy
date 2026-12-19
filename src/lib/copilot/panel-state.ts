// ============================================
// Copilote — état complet du panneau d'une conversation (serveur uniquement)
// ============================================
// Assemble : dernière analyse (relue), corrections humaines, intention
// retenue, informations fusionnées, qualification et plan d'écran. Fonctionne
// sans modèle : sans analyse v2, l'intention v1 sert de repli, étiquetée.

import { formatMoney, getAppConfig } from '@/lib/config/app-config'
import { OBJECTIONS } from '@/lib/inbox/analysis'
import { createAdminClient } from '@/lib/supabase/admin'
import { analysisNeed, readStoredAnalysis, ANALYSIS_NEED_LABELS, type AnalysisNeed } from './analysis-rules'
import { CRITERIA_LABELS, CRITERION_KEYS, FORMATION_TYPES, FORMATS, type CriterionKey } from './criteria'
import { FACT_KEYS, FACTS, type FactKey } from './facts'
import { FIELD_STATES, isKnown, mergeField, validateCorrection, type Correction, type FieldState, type MergedField } from './fields'
import { panelPlan, type PanelSection } from './panel-plan'
import { qualificationStatus } from './qualification'
import { getCopilotSettings } from './service'
import { CONFIDENCES, fromLegacyIntent, INTENTS, isIntent, type Confidence, type CopilotIntent } from './taxonomy'

type Db = ReturnType<typeof createAdminClient>

export interface FieldView {
  kind: 'criterion' | 'fact'
  key: string
  label: string
  /** Valeur brute (pour confirmer ou pré-remplir une correction), null si inconnue. */
  value: string | number | null
  /** Valeur lisible (format, montant, mois), null si inconnue. */
  display: string | null
  state: FieldState
  stateLabel: string
  /** Référence du message d'où vient l'information (clic → message). */
  sourceRef: string | null
}

export interface CopilotPanelDto {
  enabled: true
  intent: CopilotIntent
  intentLabel: string
  /** forced : corrigée par un humain · model : analyse v2 · legacy : qualification v1 · none : rien encore. */
  intentSource: 'forced' | 'model' | 'legacy' | 'none'
  confidence: Confidence | null
  confidenceLabel: string | null
  secondaryIntents: { key: CopilotIntent; label: string }[]
  language: string | null
  summary: string
  /** Freins exprimés par le contact (libellés), d'après la dernière analyse. */
  objections: string[]
  evidenceRefs: string[]
  criteria: FieldView[]
  facts: FieldView[]
  qualification: {
    required: { kind: string; key: string; label: string; known: boolean; question: string }[]
    nextQuestion: string | null
    completeness: number
  }
  sections: PanelSection[]
  analysis: { analyzedAt: string; model: string; costAmount: number | null; costCurrency: string | null } | null
  need: AnalysisNeed
  needLabel: string | null
}

export type CopilotPanelResult = CopilotPanelDto | { enabled: false }

function monthLabel(period: string): string {
  const { locale, timezone } = getAppConfig().country
  const d = new Date(`${period}-15T12:00:00Z`)
  return Number.isNaN(d.getTime()) ? period : d.toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: timezone })
}

/** Valeur lisible d'un critère pour le collaborateur (jamais envoyée au client). */
export function displayCriterion(key: CriterionKey, value: string | number | null): string | null {
  if (value === null) return null
  switch (key) {
    case 'format':
      return FORMATS[value as keyof typeof FORMATS] ?? String(value)
    case 'formationType':
      return FORMATION_TYPES[value as keyof typeof FORMATION_TYPES] ?? String(value)
    case 'budgetMax':
      return typeof value === 'number' ? formatMoney(value) : String(value)
    case 'period':
      return monthLabel(String(value))
    case 'participants':
      return `${value} personne${Number(value) > 1 ? 's' : ''}`
    default:
      return String(value)
  }
}

function view(kind: FieldView['kind'], key: string, label: string, merged: MergedField, display: string | null): FieldView {
  return {
    kind,
    key,
    label,
    value: merged.value,
    display,
    state: merged.state,
    stateLabel: FIELD_STATES[merged.state],
    sourceRef: merged.sourceMessageId,
  }
}

/**
 * État du panneau. `enabled: false` quand le copilote est coupé : l'écran
 * n'affiche alors rien de plus qu'avant.
 */
export async function getCopilotPanel(conversationId: string, deps: { db?: Db } = {}): Promise<CopilotPanelResult> {
  const db = deps.db ?? createAdminClient()
  const settings = await getCopilotSettings(db)
  if (!settings.enabled) return { enabled: false }

  const [convRes, storedRes, fieldsRes, inboundRes, legacyRes] = await Promise.all([
    db.from('wa_conversations').select('id, last_inbound_at').eq('id', conversationId).maybeSingle(),
    db
      .from('wa_copilot_analyses')
      .select('result, schema_version, model, cost_amount, cost_currency, updated_at')
      .eq('conversation_id', conversationId)
      .maybeSingle(),
    db.from('wa_copilot_fields').select('kind, key, state, value').eq('conversation_id', conversationId),
    db.from('wa_messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversationId).eq('from_me', false),
    db
      .from('wa_conversation_analyses')
      .select('result')
      .eq('conversation_id', conversationId)
      .not('final_stage', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (!convRes.data) throw new Error('conversation introuvable')

  const stored = storedRes.data as Record<string, unknown> | null
  const analysis = stored ? readStoredAnalysis(stored.result) : null

  const corrections = new Map<string, Correction>()
  for (const row of (fieldsRes.data ?? []) as Record<string, unknown>[]) {
    const c = validateCorrection(row)
    if (c) corrections.set(`${c.kind}:${c.key}`, c)
  }

  // Intention retenue : correction humaine > analyse v2 > qualification v1.
  const forced = corrections.get('intent:intent')
  const legacyIntent = (legacyRes.data as { result?: { intent?: unknown } } | null)?.result?.intent
  let intent: CopilotIntent = 'uncertain'
  let intentSource: CopilotPanelDto['intentSource'] = 'none'
  if (forced && forced.state === 'corrected' && isIntent(forced.value)) {
    intent = forced.value
    intentSource = 'forced'
  } else if (analysis) {
    intent = analysis.intent
    intentSource = 'model'
  } else if (legacyIntent) {
    intent = fromLegacyIntent(legacyIntent)
    intentSource = 'legacy'
  }

  const criteriaMerged = new Map<CriterionKey, MergedField>()
  for (const key of CRITERION_KEYS) {
    const detected = analysis?.criteria[key] ?? null
    criteriaMerged.set(
      key,
      mergeField(detected === null ? null : { value: detected, certain: true, sourceMessageId: null }, corrections.get(`criterion:${key}`) ?? null),
    )
  }
  const factsMerged = new Map<FactKey, MergedField>()
  for (const key of FACT_KEYS) {
    const f = analysis?.facts.find((x) => x.key === key)
    factsMerged.set(
      key,
      mergeField(f ? { value: f.value, certain: f.certain, sourceMessageId: f.sourceRef } : null, corrections.get(`fact:${key}`) ?? null),
    )
  }

  const format = criteriaMerged.get('format')?.value
  const qualification = qualificationStatus({
    intent,
    format: typeof format === 'string' && format in FORMATS ? (format as keyof typeof FORMATS) : null,
    isKnown: (kind, key) => {
      const m = kind === 'criterion' ? criteriaMerged.get(key as CriterionKey) : factsMerged.get(key as FactKey)
      return m ? isKnown(m) : false
    },
  })

  const offerName = criteriaMerged.get('offerName')
  const need = analysisNeed({
    inboundCount: inboundRes.count ?? 0,
    stored: stored ? { schemaVersion: Number(stored.schema_version), analyzedAt: String(stored.updated_at) } : null,
    lastInboundAt: (convRes.data as { last_inbound_at: string | null }).last_inbound_at,
  })

  // Seules les informations connues, ou requises pour cette intention, sont montrées.
  const requiredKeys = new Set(qualification.required.map((r) => `${r.kind}:${r.key}`))
  const criteria = CRITERION_KEYS.flatMap((key) => {
    const m = criteriaMerged.get(key) as MergedField
    if (m.state === 'unknown' && !requiredKeys.has(`criterion:${key}`)) return []
    return [view('criterion', key, CRITERIA_LABELS[key], m, displayCriterion(key, m.value))]
  })
  const facts = FACT_KEYS.flatMap((key) => {
    const m = factsMerged.get(key) as MergedField
    if (m.state === 'unknown' && !requiredKeys.has(`fact:${key}`)) return []
    return [view('fact', key, FACTS[key].label, m, m.value === null ? null : String(m.value))]
  })

  return {
    enabled: true,
    intent,
    intentLabel: INTENTS[intent].label,
    intentSource,
    confidence: intentSource === 'model' && analysis ? analysis.confidence : null,
    confidenceLabel: intentSource === 'model' && analysis ? CONFIDENCES[analysis.confidence] : null,
    secondaryIntents: (analysis?.secondaryIntents ?? []).map((k) => ({ key: k, label: INTENTS[k].label })),
    language: analysis?.language ?? null,
    summary: analysis?.summary ?? '',
    objections: (analysis?.objections ?? []).map((o) => OBJECTIONS[o]),
    evidenceRefs: intentSource === 'model' ? (analysis?.evidenceRefs ?? []) : [],
    criteria,
    facts,
    qualification: {
      required: qualification.required.map((r) => ({ kind: r.kind, key: r.key, label: r.label, known: r.known, question: r.question })),
      nextQuestion: qualification.next?.question ?? null,
      completeness: qualification.completeness,
    },
    sections: panelPlan({ intent, qualification, offerKnown: offerName ? isKnown(offerName) : false }),
    analysis: stored
      ? {
          analyzedAt: String(stored.updated_at),
          model: String(stored.model),
          costAmount: stored.cost_amount === null || stored.cost_amount === undefined ? null : Number(stored.cost_amount),
          costCurrency: (stored.cost_currency as string | null) ?? null,
        }
      : null,
    need,
    needLabel: need ? ANALYSIS_NEED_LABELS[need] : null,
  }
}
