// ============================================
// Copilote — faits du contact (pur)
// ============================================
// Informations libres sur le contact, chacune sourcée par le numéro de la
// ligne du dialogue (#1, #2…) où le client le dit. Le modèle ne voit jamais
// les identifiants de message : le code traduit les numéros.

export const FACTS = {
  job: { label: 'Métier ou poste', prompt: 'métier ou poste occupé' },
  goal: { label: 'Objectif', prompt: 'ce qu’il veut savoir faire ou obtenir grâce à la formation' },
  digital_level: { label: 'Niveau numérique', prompt: 'aisance avec l’ordinateur ou l’IA, dans ses mots' },
  organization: { label: 'Structure', prompt: 'nom ou type de l’entreprise, de l’institution ou de l’école' },
  decision_role: { label: 'Rôle dans la décision', prompt: 'décide seul, propose à un responsable, ou responsable formation' },
  payer: { label: 'Qui paie', prompt: 'lui-même, son employeur ou un autre financeur' },
  deadline: { label: 'Échéance', prompt: 'quand il veut ou doit être formé, dans ses mots' },
  payment_method: { label: 'Moyen de paiement envisagé', prompt: 'moyen de paiement qu’il cite' },
} as const

export type FactKey = keyof typeof FACTS
export const FACT_KEYS = Object.keys(FACTS) as FactKey[]

export interface Fact {
  key: FactKey
  value: string
  /** Numéro de ligne du dialogue (1 = plus ancienne ligne envoyée au modèle). */
  sourceLine: number
  /** Faux si le client l'évoque sans le confirmer. */
  certain: boolean
}

export const MAX_FACT_VALUE = 120

/** Vrai si la valeur est une clé de fait connue. */
export function isFactKey(value: unknown): value is FactKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FACTS, value)
}

/** Nettoie une valeur de fait : texte d'une ligne, borné ; null si vide. */
export function normalizeFactValue(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const t = String(value).replace(/\s+/g, ' ').trim().slice(0, MAX_FACT_VALUE)
  return t ? t : null
}

/**
 * Ramène la liste rendue par le modèle à des faits valides :
 * clé hors liste, valeur vide ou source absente / hors du dialogue → écarté ;
 * une seule valeur par clé, la plus récente (le client a pu changer d'avis).
 * Ne lève jamais.
 *
 * @example
 * validateFacts([{ key: 'job', value: 'Comptable', source: 3, certain: true }], 10)
 * // [{ key: 'job', value: 'Comptable', sourceLine: 3, certain: true }]
 */
export function validateFacts(raw: unknown, lineCount: number): Fact[] {
  if (!Array.isArray(raw)) return []
  const byKey = new Map<FactKey, Fact>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    if (!isFactKey(r.key)) continue
    const value = normalizeFactValue(r.value)
    const line = typeof r.source === 'number' ? r.source : Number(String(r.source ?? '').replace(/^#/, ''))
    if (!value || !Number.isInteger(line) || line < 1 || line > lineCount) continue
    const fact: Fact = { key: r.key, value, sourceLine: line, certain: r.certain !== false }
    const previous = byKey.get(r.key)
    if (!previous || previous.sourceLine <= line) byKey.set(r.key, fact)
  }
  return FACT_KEYS.flatMap((k) => (byKey.has(k) ? [byKey.get(k) as Fact] : []))
}

/**
 * Traduit des numéros de ligne en identifiants de message.
 * `lineIds[0]` est l'identifiant de la ligne #1. Numéro inconnu → ignoré.
 *
 * @example
 * linesToMessageIds([2, 9], ['a', 'b', 'c']) // ['b']
 */
export function linesToMessageIds(lines: readonly number[], lineIds: readonly string[]): string[] {
  const out: string[] = []
  for (const n of lines) {
    const id = Number.isInteger(n) && n >= 1 ? lineIds[n - 1] : undefined
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}
