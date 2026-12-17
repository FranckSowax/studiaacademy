// ============================================
// Copilote — fusion analyse / corrections humaines (pur)
// ============================================
// Les corrections sont stockées à part (wa_copilot_fields) et ne sont jamais
// écrasées par une ré-analyse : la valeur affichée est la correction si elle
// existe, sinon l'analyse, sinon « inconnue ».

import { isCriterionKey, normalizeCriterion, type CriterionKey } from './criteria'
import { isFactKey, normalizeFactValue, type FactKey } from './facts'
import { isIntent, type CopilotIntent } from './taxonomy'

export const FIELD_STATES = {
  detected: 'Détectée',
  uncertain: 'Incertaine',
  corrected: 'Corrigée',
  confirmed: 'Confirmée',
  cleared: 'Effacée',
  unknown: 'Inconnue',
} as const
export type FieldState = keyof typeof FIELD_STATES

export type CorrectionState = 'corrected' | 'confirmed' | 'cleared'
export type FieldKind = 'criterion' | 'fact' | 'intent'

export interface Correction {
  kind: FieldKind
  /** Clé du critère ou du fait ; « intent » pour l'intention forcée. */
  key: string
  state: CorrectionState
  /** Valeur retenue ; null pour un effacement. */
  value: string | number | null
}

export interface Detected {
  value: string | number
  /** Faux si le client l'évoque sans confirmer. */
  certain: boolean
  /** Message d'où vient l'information (null : critère sans source). */
  sourceMessageId: string | null
}

export interface MergedField {
  value: string | number | null
  state: FieldState
  sourceMessageId: string | null
}

/**
 * Valeur affichée d'une information.
 * Correction > analyse > inconnue. Une information effacée reste effacée
 * même si l'analyse suivante la retrouve : seul un humain la rend à l'analyse.
 *
 * @example
 * mergeField({ value: 'online', certain: true, sourceMessageId: 'm1' }, null)
 * // { value: 'online', state: 'detected', sourceMessageId: 'm1' }
 */
export function mergeField(detected: Detected | null, correction: Correction | null): MergedField {
  if (correction) {
    if (correction.state === 'cleared') return { value: null, state: 'cleared', sourceMessageId: null }
    return {
      value: correction.value,
      state: correction.state,
      // Confirmer une valeur détectée garde sa source ; une correction n'en a pas.
      sourceMessageId: correction.state === 'confirmed' && detected?.value === correction.value ? detected.sourceMessageId : null,
    }
  }
  if (detected) return { value: detected.value, state: detected.certain ? 'detected' : 'uncertain', sourceMessageId: detected.sourceMessageId }
  return { value: null, state: 'unknown', sourceMessageId: null }
}

/** Une information compte comme connue pour la qualification. */
export function isKnown(field: MergedField): boolean {
  return field.value !== null && field.state !== 'uncertain'
}

/**
 * Intention retenue : celle forcée par un humain, sinon celle de l'analyse.
 *
 * @example
 * effectiveIntent('explore_offer', 'company') // 'company'
 */
export function effectiveIntent(model: CopilotIntent, forced: CopilotIntent | null): CopilotIntent {
  return forced ?? model
}

/**
 * Valide une correction reçue du navigateur. null si elle est invalide :
 * clé inconnue, état inconnu, valeur absente ou invalide pour un état qui en demande une.
 *
 * @example
 * validateCorrection({ kind: 'criterion', key: 'participants', state: 'corrected', value: '8' })
 * // { kind: 'criterion', key: 'participants', state: 'corrected', value: 8 }
 */
export function validateCorrection(raw: unknown): Correction | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const state = r.state
  if (state !== 'corrected' && state !== 'confirmed' && state !== 'cleared') return null

  let value: string | number | null = null
  if (r.kind === 'criterion') {
    if (!isCriterionKey(r.key)) return null
    if (state !== 'cleared') value = normalizeCriterion(r.key as CriterionKey, r.value)
  } else if (r.kind === 'fact') {
    if (!isFactKey(r.key)) return null
    if (state !== 'cleared') value = normalizeFactValue(r.value)
  } else if (r.kind === 'intent') {
    if (r.key !== 'intent' || state === 'confirmed') return null
    if (state === 'corrected') {
      if (!isIntent(r.value)) return null
      value = r.value
    }
  } else {
    return null
  }
  if (state !== 'cleared' && value === null) return null
  return { kind: r.kind, key: r.key as CriterionKey | FactKey | 'intent', state, value }
}
