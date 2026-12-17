// ============================================
// Copilote — critères de l'offre (pur)
// ============================================
// Un critère correspond à un champ réel du catalogue ou à une règle réelle
// (tarif groupe dès 3 participants) : il sert à filtrer. Ce qui ne filtre
// pas est un fait (facts.ts). Source : profil-activite.md §2.

export const FORMATS = {
  online: 'En ligne',
  in_person: 'Présentiel',
  company: 'En entreprise',
} as const
export type Format = keyof typeof FORMATS

/** Valeurs de formations.type_formation (migration 20261221120000). */
export const FORMATION_TYPES = {
  atelier_masterclass: 'Ateliers & Masterclass',
  formation_courte: 'Formations courtes',
  formation_certifiante: 'Formations certifiantes',
  formation_partenaire: 'Formations partenaires',
  formation_metier: 'Formations métier',
  formation_entreprise: 'Formations entreprise',
  preparation_concours: 'Préparations concours & recrutements',
} as const
export type FormationType = keyof typeof FORMATION_TYPES

export interface Criteria {
  /** Format souhaité. */
  format: Format | null
  /** Thématique, comparée à formations.categorie. */
  theme: string | null
  formationType: FormationType | null
  /** Secteur métier, comparé à formations.secteur_slug. */
  sector: string | null
  /** Budget maximal par personne, dans la devise configurée (entier). */
  budgetMax: number | null
  /** Mois souhaité, AAAA-MM. */
  period: string | null
  /** Ville, pour le présentiel. */
  city: string | null
  /** Nombre de personnes à inscrire (tarif groupe à partir de 3). */
  participants: number | null
  /** Offre nommée par le client, telle qu'il la nomme (rapprochée du catalogue par le code). */
  offerName: string | null
}

export type CriterionKey = keyof Criteria

export const CRITERIA_LABELS: Record<CriterionKey, string> = {
  format: 'Format',
  theme: 'Thème',
  formationType: 'Type de formation',
  sector: 'Secteur métier',
  budgetMax: 'Budget par personne',
  period: 'Période souhaitée',
  city: 'Ville',
  participants: 'Nombre de personnes',
  offerName: 'Offre demandée',
}

/** Description donnée au modèle pour chaque critère. */
export const CRITERIA_PROMPT: Record<CriterionKey, string> = {
  format: `format souhaité : ${Object.keys(FORMATS).join(' | ')}`,
  theme: 'thématique en quelques mots (ex. « intelligence artificielle », « bureautique »)',
  formationType: `type : ${Object.keys(FORMATION_TYPES).join(' | ')}`,
  sector: 'secteur d’activité du client s’il cherche une formation métier (ex. « santé », « banque »)',
  budgetMax: 'budget maximal par personne que le client a lui-même annoncé, en nombre entier',
  period: 'mois souhaité au format AAAA-MM, seulement si le client le dit',
  city: 'ville où il veut suivre une formation en présentiel',
  participants: 'nombre de personnes à inscrire, entier',
  offerName: 'nom de la formation ou de l’événement que le client cite, tel quel',
}

export const EMPTY_CRITERIA: Criteria = {
  format: null,
  theme: null,
  formationType: null,
  sector: null,
  budgetMax: null,
  period: null,
  city: null,
  participants: null,
  offerName: null,
}

export const CRITERION_KEYS = Object.keys(EMPTY_CRITERIA) as CriterionKey[]

const MAX_TEXT = 80
const MAX_BUDGET = 100_000_000
const MAX_PARTICIPANTS = 1000
const PERIOD_RE = /^(20\d\d)-(0[1-9]|1[0-2])$/

function text(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)
  return t ? t : null
}

function intIn(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[\s.]/g, '')) : NaN
  if (!Number.isFinite(n)) return null
  const r = Math.round(n)
  return r >= min && r <= max ? r : null
}

function oneOf<T extends string>(v: unknown, allowed: Record<T, string>): T | null {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(allowed, v) ? (v as T) : null
}

/**
 * Valide un critère seul (saisie d'un collaborateur ou sortie du modèle).
 * Valeur invalide → null : un critère douteux vaut « inconnu », jamais une invention.
 *
 * @example
 * normalizeCriterion('participants', '12') // 12
 * normalizeCriterion('period', 'mars')     // null
 */
export function normalizeCriterion<K extends CriterionKey>(key: K, value: unknown): Criteria[K] {
  switch (key) {
    case 'format':
      return oneOf(value, FORMATS) as Criteria[K]
    case 'formationType':
      return oneOf(value, FORMATION_TYPES) as Criteria[K]
    case 'budgetMax':
      return intIn(value, 1, MAX_BUDGET) as Criteria[K]
    case 'participants':
      return intIn(value, 1, MAX_PARTICIPANTS) as Criteria[K]
    case 'period': {
      const t = text(value)
      return (t && PERIOD_RE.test(t) ? t : null) as Criteria[K]
    }
    default:
      return text(value) as Criteria[K]
  }
}

const SNAKE: Record<CriterionKey, string> = {
  format: 'format',
  theme: 'theme',
  formationType: 'formation_type',
  sector: 'sector',
  budgetMax: 'budget_max',
  period: 'period',
  city: 'city',
  participants: 'participants',
  offerName: 'offer_name',
}

/** Nom JSON (snake_case) d'un critère, tel que le modèle le reçoit et le rend. */
export function criterionJsonKey(key: CriterionKey): string {
  return SNAKE[key]
}

/** Vrai si la valeur est une clé de critère connue. */
export function isCriterionKey(value: unknown): value is CriterionKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EMPTY_CRITERIA, value)
}

/**
 * Critères complets à partir d'un objet quelconque (clés snake_case ou camelCase).
 * Ne lève jamais.
 */
export function validateCriteria(raw: unknown): Criteria {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: Record<CriterionKey, unknown> = { ...EMPTY_CRITERIA }
  for (const key of CRITERION_KEYS) out[key] = normalizeCriterion(key, r[SNAKE[key]] ?? r[key])
  return out as unknown as Criteria
}
