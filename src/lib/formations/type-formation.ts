/**
 * Catégorie (« type ») d'une formation : colonne `formations.type_formation`,
 * enum Postgres `formation_type` (migration 20261221120000_formations_type.sql).
 *
 * À ne pas confondre avec `formations.categorie`, texte libre qui reste la thématique
 * (secteur, sujet) et sert aux filtres du catalogue.
 */

/** Les sept catégories, dans l'ordre d'affichage. Mêmes valeurs que l'enum Postgres. */
export const TYPES_FORMATION = [
  'atelier_masterclass',
  'formation_courte',
  'formation_certifiante',
  'formation_partenaire',
  'formation_metier',
  'formation_entreprise',
  'preparation_concours',
] as const

export type TypeFormation = (typeof TYPES_FORMATION)[number]

/** Valeur par défaut de la colonne, et repli pour une valeur absente ou inconnue. */
export const TYPE_FORMATION_PAR_DEFAUT: TypeFormation = 'formation_courte'

/** Catégories qui ont chacune leur ligne sur la page d'accueil. */
export const TYPES_ACCUEIL: readonly TypeFormation[] = [
  'atelier_masterclass',
  'formation_courte',
  'formation_certifiante',
]

export const LIBELLES_TYPE_FORMATION: Record<TypeFormation, string> = {
  atelier_masterclass: 'Ateliers & Masterclass',
  formation_courte: 'Formations courtes',
  formation_certifiante: 'Formations certifiantes',
  formation_partenaire: 'Formations partenaires',
  formation_metier: 'Formations métier',
  formation_entreprise: 'Formations entreprise',
  preparation_concours: 'Préparations concours & recrutements',
}

/** Couleur de fond du badge (texte blanc, contraste ≥ 4.5:1). */
export const COULEURS_TYPE_FORMATION: Record<TypeFormation, string> = {
  atelier_masterclass: '#7a3410',
  formation_courte: '#b8541c',
  formation_certifiante: '#141828',
  formation_partenaire: '#0f5f59',
  formation_metier: '#8a3d12',
  formation_entreprise: '#374151',
  preparation_concours: '#1f5f3a',
}

const ENSEMBLE = new Set<string>(TYPES_FORMATION)

/**
 * Vrai si `valeur` est l'une des sept catégories.
 *
 * @example
 * estTypeFormation('formation_courte') // true
 */
export function estTypeFormation(valeur: unknown): valeur is TypeFormation {
  return typeof valeur === 'string' && ENSEMBLE.has(valeur)
}

/** Libellé affiché d'une catégorie ; null si la valeur n'en est pas une. */
export function libelleTypeFormation(valeur: unknown): string | null {
  return estTypeFormation(valeur) ? LIBELLES_TYPE_FORMATION[valeur] : null
}

/**
 * Catégorie d'une formation, avec repli sur « Formations courtes » : la colonne
 * est absente tant que la migration n'est pas appliquée.
 */
export function normaliserTypeFormation(valeur: unknown): TypeFormation {
  return estTypeFormation(valeur) ? valeur : TYPE_FORMATION_PAR_DEFAUT
}

export interface GroupeTypeFormation<T> {
  type: TypeFormation
  libelle: string
  items: T[]
}

/**
 * Regroupe des formations par catégorie, dans l'ordre de `TYPES_FORMATION`
 * (ou de `types`), en gardant l'ordre des formations au sein de chaque groupe.
 *
 * @example
 * regrouperParType(formations, { types: TYPES_ACCUEIL, garderVides: true })
 */
export function regrouperParType<T extends { type_formation?: string | null }>(
  formations: readonly T[],
  options: { types?: readonly TypeFormation[]; garderVides?: boolean } = {},
): GroupeTypeFormation<T>[] {
  const types = options.types ?? TYPES_FORMATION
  const parType = new Map<TypeFormation, T[]>(types.map((t) => [t, []]))
  for (const f of formations) parType.get(normaliserTypeFormation(f.type_formation))?.push(f)
  return types
    .map((type) => ({ type, libelle: LIBELLES_TYPE_FORMATION[type], items: parType.get(type) ?? [] }))
    .filter((g) => options.garderVides || g.items.length > 0)
}
