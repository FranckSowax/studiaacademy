// ============================================
// Copilote — stratégies de réponse et filtre d'interdits (pur)
// ============================================
// La consigne demande au modèle de ne donner ni montant, ni date, ni lien,
// ni promesse. Elle ne suffit jamais : ce filtre est la garantie. Toute
// proposition qui contient un interdit est écartée, et l'écran dit combien.

export const STRATEGIES = {
  qualify: {
    label: 'Qualifier',
    instruction: 'pose UNE question pour obtenir l’information prioritaire qui manque',
  },
  advance: {
    label: 'Faire avancer',
    instruction: 'propose UNE étape simple à accepter, adaptée à l’avancement (recevoir une sélection, une fiche, son inscription)',
  },
  objection: {
    label: 'Traiter une objection',
    instruction: 'reconnais d’abord le frein exprimé, puis réponds-y sans forcer ; s’il n’y en a pas, rassure sur ce qui inquiète souvent',
  },
} as const

export type Strategy = keyof typeof STRATEGIES
export const STRATEGY_KEYS = Object.keys(STRATEGIES) as Strategy[]

export const REJECTION_REASONS = {
  amount: 'montant',
  date: 'date ou délai chiffré',
  link: 'lien',
  availability: 'disponibilité ou places',
  promise: 'promesse non vérifiable',
  duplicate: 'doublon',
  too_long: 'trop longue',
  empty: 'vide',
} as const
export type RejectionReason = keyof typeof REJECTION_REASONS

export const MAX_SUGGESTION_LENGTH = 600

const MONTHS =
  'janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|january|february|march|april|june|july|august|september|october|november|december'

/** Motifs interdits, dans l'ordre où ils sont testés. Testés sur des formulations réelles (FCFA, Gabon). */
const FORBIDDEN: { reason: RejectionReason; re: RegExp }[] = [
  // 50 000 FCFA · 50.000 F · 50k · 75 000 F CFA · 100 € · XAF 20000
  { reason: 'amount', re: /\d[\d\s.,]*\s*(?:f\s?cfa|cfa|xaf|francs?|euros?|€|\$|k\b|f\b)/i },
  { reason: 'amount', re: /(?:xaf|fcfa|€|\$)\s*\d/i },
  // Grands nombres : 75000, 50 000 (un montant ou une année, interdits tous deux)
  { reason: 'amount', re: /\b\d{1,3}(?:[\s.  ]\d{3})+\b|\b\d{4,}\b/ },
  // 12 janvier · 3/02 · 15-03 · dans 3 jours · 2 semaines · 10h · 48 h
  { reason: 'date', re: new RegExp(`\\b\\d{1,2}(?:er)?\\s+(?:${MONTHS})\\b`, 'i') },
  { reason: 'date', re: /\b\d{1,2}\s*[/.-]\s*\d{1,2}\b/ },
  { reason: 'date', re: /\b\d+\s*(?:jours?|semaines?|mois|heures?|h\b|min(?:utes?)?\b|days?|weeks?|months?|hours?)/i },
  { reason: 'date', re: /\b(?:demain|après-demain|apres-demain|tomorrow)\b/i },
  // Liens
  { reason: 'link', re: /https?:\/\/|www\.|\b[\w-]+\.(?:com|academy|ga|org|net|fr|io)\b/i },
  // Places restantes
  { reason: 'availability', re: /\b(?:\d+|plus que|il reste|derni[èe]res?)\s+places?\b|\bcomplet\b/i },
  // Promesses : diplôme, reconnaissance officielle, emploi, prise en charge, remboursement
  { reason: 'promise', re: /dipl[oô]m|reconnu(?:e)? par l['’][ée]tat|certifi(?:cat|ée?)\s+(?:officiel|reconnu)|garanti|pris(?:e)? en charge|rembours/i },
]

/**
 * Raison pour laquelle un texte est interdit, ou null s'il peut être proposé.
 *
 * @example
 * forbiddenReason('La formation coûte 75 000 FCFA') // 'amount'
 * forbiddenReason('Je vous envoie la fiche tout de suite 👍') // null
 */
export function forbiddenReason(text: string): RejectionReason | null {
  for (const { reason, re } of FORBIDDEN) if (re.test(text)) return reason
  return null
}

export interface Candidate {
  strategy: Strategy
  text: string
}

export interface FilterResult {
  /** Au plus une proposition par stratégie, la première valable. */
  kept: Candidate[]
  /** Nombre de propositions écartées, par raison. */
  rejected: Partial<Record<RejectionReason, number>>
  rejectedTotal: number
}

const normalize = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Relit les propositions du modèle : écarte les interdits, les doublons, les
 * textes vides ou trop longs, et garde la première valable par stratégie.
 *
 * @example
 * filterSuggestions([{ strategy: 'advance', text: 'Prix : 50 000 F' }]).rejected // { amount: 1 }
 */
export function filterSuggestions(candidates: readonly Candidate[]): FilterResult {
  const kept: Candidate[] = []
  const seen = new Set<string>()
  const rejected: Partial<Record<RejectionReason, number>> = {}
  let rejectedTotal = 0
  const reject = (r: RejectionReason) => {
    rejected[r] = (rejected[r] ?? 0) + 1
    rejectedTotal++
  }
  for (const c of candidates) {
    const text = typeof c.text === 'string' ? c.text.trim() : ''
    if (!text) {
      reject('empty')
      continue
    }
    if (text.length > MAX_SUGGESTION_LENGTH) {
      reject('too_long')
      continue
    }
    const reason = forbiddenReason(text)
    if (reason) {
      reject(reason)
      continue
    }
    const key = normalize(text)
    if (seen.has(key)) {
      reject('duplicate')
      continue
    }
    seen.add(key)
    // Une stratégie déjà servie : la proposition n'est pas fautive, simplement en trop.
    if (!kept.some((k) => k.strategy === c.strategy)) kept.push({ strategy: c.strategy, text })
  }
  return { kept, rejected, rejectedTotal }
}
