import { libelleTypeFormation, normaliserTypeFormation, type TypeFormation } from './type-formation'

/** Règles de tri et de filtre du catalogue public (/formations) : fonctions pures. */

export interface FormationFiltrable {
  titre: string
  sous_titre: string | null
  categorie: string | null
  type_formation?: string | null
  niveau: string | null
  prix_fcfa: number | null
}

export const TRANCHES_PRIX = [
  { valeur: 'gratuit', libelle: 'Gratuit', test: (p: number) => p === 0 },
  { valeur: 'moins60', libelle: 'Jusqu’à 60 000 FCFA', test: (p: number) => p > 0 && p <= 60_000 },
  { valeur: '60a100', libelle: 'De 60 000 à 100 000 FCFA', test: (p: number) => p > 60_000 && p <= 100_000 },
  { valeur: 'plus100', libelle: 'Plus de 100 000 FCFA', test: (p: number) => p > 100_000 },
] as const

export type TranchePrix = (typeof TRANCHES_PRIX)[number]['valeur']

export interface FiltresCatalogue {
  q: string
  type: TypeFormation | null
  secteur: string | null
  niveau: string | null
  prix: TranchePrix | null
}

export const SANS_FILTRE: FiltresCatalogue = { q: '', type: null, secteur: null, niveau: null, prix: null }

const SANS_SECTEUR = 'Autres formations'

/** Secteur affiché : texte libre saisi dans l'admin, avec une majuscule au début. */
export function secteurDe(f: Pick<FormationFiltrable, 'categorie'>): string {
  const s = f.categorie?.trim() || SANS_SECTEUR
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Texte comparable : minuscules, sans accents. */
const cle = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Formations qui répondent à tous les filtres ; chaque mot de la recherche doit être trouvé.
 *
 * @example
 * filtrerCatalogue(formations, { ...SANS_FILTRE, q: 'excel' })
 */
export function filtrerCatalogue<T extends FormationFiltrable>(formations: readonly T[], filtres: FiltresCatalogue): T[] {
  const mots = cle(filtres.q).split(/\s+/).filter(Boolean)
  const tranche = TRANCHES_PRIX.find((t) => t.valeur === filtres.prix)
  return formations.filter((f) => {
    if (filtres.type && normaliserTypeFormation(f.type_formation) !== filtres.type) return false
    if (filtres.secteur && secteurDe(f) !== filtres.secteur) return false
    if (filtres.niveau && f.niveau !== filtres.niveau) return false
    if (tranche && !tranche.test(f.prix_fcfa ?? 0)) return false
    if (mots.length === 0) return true
    const texte = cle([f.titre, f.sous_titre, f.categorie, libelleTypeFormation(f.type_formation)].filter(Boolean).join(' '))
    return mots.every((m) => texte.includes(m))
  })
}
