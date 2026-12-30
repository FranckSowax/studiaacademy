import {
  type Categorie,
  categorieDe,
  cleMois,
  type Concours,
  type Echeance,
  type Formule,
  formuleDeGrille,
  inscriptionSeule,
  LIBELLES_FAMILLES,
  LIBELLES_ZONES,
  libelleMois,
  parcoursConseille,
  prixDemande,
  statutAffiche,
  selectionParEntretien,
} from './regles'

/** Règles d'affichage de la liste /concours : recherche, groupes, échéance en clair, prix. Pur, sans accès réseau ni base. */

/** Ce que la liste affiche d'une fiche. WHY: les textes longs de la fiche n'ont pas à partir dans le code de la page. */
export type FicheCalendrier = Pick<
  Concours,
  | 'id'
  | 'slug'
  | 'famille'
  | 'offre'
  | 'zone'
  | 'intitule'
  | 'organisme'
  | 'statut'
  | 'date_ouverture'
  | 'date_limite'
  | 'date_epreuve'
  | 'dates_note'
  | 'prepa_prix_fcfa'
  | 'image_url'
  | 'durees_prepa'
  | 'date_verif'
>

export function versFicheCalendrier(c: Concours): FicheCalendrier {
  const { id, slug, famille, offre, zone, intitule, organisme, statut, date_ouverture, date_limite, date_epreuve, dates_note, prepa_prix_fcfa, image_url, durees_prepa, date_verif } = c
  return { id, slug, famille, offre, zone, intitule, organisme, statut, date_ouverture, date_limite, date_epreuve, dates_note, prepa_prix_fcfa, image_url, durees_prepa, date_verif }
}

// ─── Recherche ───────────────────────────────────────────────────────

const normaliser = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

const mots = (s: string) => normaliser(s).split(/[^a-z0-9]+/).filter(Boolean)

/**
 * Vrai si chaque mot cherché commence un mot de la fiche (nom, organisme, type ou zone), sans tenir
 * compte des accents ni des majuscules.
 * WHY: début de mot et non « contient », sinon « ENA » remonterait tout ce qui contient « partenariat ».
 *
 * @example
 * correspond(ficheEna, 'ena gabon') // true
 */
export function correspond(c: Pick<Concours, 'intitule' | 'organisme' | 'famille' | 'zone'>, recherche: string): boolean {
  const cherches = mots(recherche)
  if (cherches.length === 0) return true
  const texte = `${c.intitule} ${c.organisme} ${LIBELLES_FAMILLES[c.famille]} ${LIBELLES_ZONES[c.zone]}`
  // « AI-901 » se trouve aussi en tapant « ai901 ».
  const colles = texte.split(/\s+/).map((m) => mots(m).join(''))
  const disponibles = [...mots(texte), ...colles]
  return cherches.every((q) => disponibles.some((m) => m.startsWith(q)))
}

// ─── Groupes ─────────────────────────────────────────────────────────

/** Mois de la prochaine échéance (AAAA-MM), ou l'un des trois groupes sans date. */
export function groupeDe(c: FicheCalendrier, aujourdHui: string): string {
  const statut = statutAffiche(c, aujourdHui)
  if (statut === 'clos') return 'clos'
  const mois = cleMois(c, aujourdHui)
  if (mois !== 'sans-date') return mois
  return statut === 'permanent' ? 'libre' : 'a_venir'
}

const TITRES_GROUPES: Record<string, string> = {
  libre: 'À passer quand vous voulez',
  a_venir: 'Dates pas encore publiées',
  clos: 'Sessions closes',
}

export const titreGroupe = (cle: string): string => TITRES_GROUPES[cle] ?? libelleMois(cle)

/** Regroupe des fiches déjà triées, dans leur ordre d'arrivée. */
export function grouper<T extends FicheCalendrier>(fiches: readonly T[], aujourdHui: string): Array<[string, T[]]> {
  const g = new Map<string, T[]>()
  for (const c of fiches) {
    const cle = groupeDe(c, aujourdHui)
    g.set(cle, [...(g.get(cle) ?? []), c])
  }
  return [...g.entries()]
}

// ─── Échéance en clair ───────────────────────────────────────────────

const VERBES: Record<NonNullable<Echeance['quoi']>, string> = {
  ouverture: 'Ouvre',
  cloture: 'Ferme',
  epreuve: 'Épreuve',
}

/**
 * Échéance en toutes lettres : « J-30 » ne disait pas s'il était trop tôt ou presque trop tard.
 *
 * @example
 * phraseEcheance({ date: '2027-01-29', quoi: 'cloture', jours: 30 }) // 'Ferme dans 30 jours'
 */
export function phraseEcheance(e: Echeance): string | null {
  if (e.quoi === null || e.jours === null) return null
  const quand = e.jours === 0 ? 'aujourd’hui' : e.jours === 1 ? 'demain' : `dans ${e.jours} jours`
  return `${VERBES[e.quoi]} ${quand}`
}

// ─── Prix ────────────────────────────────────────────────────────────

export interface PrixPrepa {
  /** Même montant que le formulaire de la fiche ; null si le tarif se demande sur WhatsApp. */
  prix: number | null
  /** Formule conseillée ; null pour un prix unique (recrutement) ou sans prix. */
  formule: Formule | null
  /** Vrai si les autres formules coûtent plus cher : le prix s'affiche précédé de « dès ». */
  aPartirDe: boolean
}

/** Prix annoncé pour une fiche (préparation, ou aide à l'inscription si elle est seule), avec les règles de son formulaire. */
export function prixPrepa(
  c: Pick<Concours, 'famille' | 'offre' | 'statut' | 'date_limite' | 'date_epreuve' | 'prepa_prix_fcfa' | 'durees_prepa'>,
  aujourdHui: string,
): PrixPrepa {
  const categorie: Categorie = categorieDe(c.famille)
  if (inscriptionSeule(c)) {
    return { prix: prixDemande(c.prepa_prix_fcfa, 'standard', 'inscription', categorie), formule: null, aPartirDe: false }
  }
  if (selectionParEntretien(categorie)) {
    return { prix: prixDemande(c.prepa_prix_fcfa, 'standard', 'preparation', categorie), formule: null, aPartirDe: false }
  }
  if (c.prepa_prix_fcfa === null) return { prix: null, formule: null, aPartirDe: false }
  const parcours = parcoursConseille(c, aujourdHui)
  const formule = formuleDeGrille(parcours) as Formule
  return { prix: prixDemande(c.prepa_prix_fcfa, parcours, 'preparation', categorie), formule, aPartirDe: formule === 'standard' }
}
