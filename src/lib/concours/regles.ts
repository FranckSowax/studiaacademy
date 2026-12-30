import { z } from 'zod'

/**
 * Règles du calendrier des concours et certifications : libellés, forme des fiches envoyées
 * par Cléo (l'agent de veille), échéance d'une fiche, parcours de préparation selon le temps
 * restant. Pur (aucun accès réseau ni base) : testable tel quel.
 */

export const FAMILLES = [
  'certification',
  'test_langue',
  'concours_emploi',
  'concours_ecole',
  'programme_jeunes_pro',
  'volontariat',
  'competition',
  'recrutement',
  'bourse',
  'stage',
] as const
export type Famille = (typeof FAMILLES)[number]

export const LIBELLES_FAMILLES: Record<Famille, string> = {
  certification: 'Certification',
  test_langue: 'Test de langue',
  concours_emploi: 'Concours de recrutement',
  concours_ecole: "Concours d'école",
  programme_jeunes_pro: 'Programme jeunes professionnels',
  volontariat: 'Volontariat',
  competition: 'Compétition',
  recrutement: 'Recrutement',
  bourse: 'Bourse',
  stage: 'Stage',
}

// ─── Cinq catégories : concours, bourse, stage, certification, recrutement ──

export const CATEGORIES = ['concours', 'bourse', 'stage', 'certification', 'recrutement'] as const
export type Categorie = (typeof CATEGORIES)[number]

/** Catégorie affichée au public pour chaque famille de fiche. */
export const CATEGORIE_DE_FAMILLE: Record<Famille, Categorie> = {
  concours_emploi: 'concours',
  concours_ecole: 'concours',
  competition: 'concours',
  certification: 'certification',
  test_langue: 'certification',
  recrutement: 'recrutement',
  programme_jeunes_pro: 'recrutement',
  volontariat: 'recrutement',
  bourse: 'bourse',
  stage: 'stage',
}

export function categorieDe(famille: Famille): Categorie {
  return CATEGORIE_DE_FAMILLE[famille]
}

/** Stages et recrutements : pas d'examen, donc une préparation à l'entretien à prix unique. */
export function selectionParEntretien(categorie: Categorie): boolean {
  return categorie === 'recrutement' || categorie === 'stage'
}

/** Ce que le candidat doit comprendre de chaque catégorie, et ce que Studia lui propose. */
export const INFOS_CATEGORIES: Record<Categorie, { libelle: string; pluriel: string; definition: string; offre: string; couleur: string }> =
  {
    concours: {
      libelle: 'Concours',
      pluriel: 'Concours',
      definition:
        'Une sélection à date fixe, avec des épreuves écrites, souvent suivies d’un oral, et un nombre de places limité : banques centrales, écoles, fonction publique. Les meilleurs sont classés et retenus.',
      offre: 'Préparation en ligne calée sur le temps qu’il vous reste : Standard, Intensif ou Commando.',
      couleur: 'bg-[#b8541c] text-white',
    },
    bourse: {
      libelle: 'Bourse',
      pluriel: 'Bourses',
      definition:
        'Un financement pour vos études, accordé par un État, une fondation ou une école. La sélection se fait sur dossier, puis souvent en entretien.',
      offre: 'Aide au dossier et préparation à l’entretien de sélection.',
      couleur: 'bg-fuchsia-700 text-white',
    },
    stage: {
      libelle: 'Stage',
      pluriel: 'Stages',
      definition:
        'Une première expérience dans une entreprise ou une organisation, pour les étudiants et les jeunes diplômés. La sélection se fait sur dossier, puis souvent en entretien.',
      offre:
        'Préparation à l’entretien de stage : plusieurs entretiens simulés face à des recruteurs différents, avec des questions qui changent à chaque fois, et des tests du domaine visé. Prix unique, sans formule intensive.',
      couleur: 'bg-indigo-700 text-white',
    },
    certification: {
      libelle: 'Certification',
      pluriel: 'Certifications',
      definition:
        'Un examen que vous passez quand vous voulez, souvent en ligne, pour prouver une compétence reconnue : Microsoft, Google, AWS, gestion de projet, tests de langue. Pas de classement : il suffit d’atteindre le score demandé.',
      offre: 'Préparation à l’examen en ligne, au rythme de la date que vous choisissez.',
      couleur: 'bg-sky-700 text-white',
    },
    recrutement: {
      libelle: 'Recrutement',
      pluriel: 'Recrutements',
      definition:
        'Une offre d’emploi ou un programme de recrutement : pas d’épreuve écrite commune. La sélection se fait sur dossier, puis en un ou plusieurs entretiens devant des recruteurs.',
      offre:
        'Préparation à l’entretien : vous passez plusieurs entretiens simulés face à des profils de recruteurs différents, avec des questions qui changent à chaque fois, et des tests techniques du métier visé. Prix unique, sans formule intensive.',
      couleur: 'bg-emerald-700 text-white',
    },
  }

// ─── Offre de Studia sur la fiche ────────────────────────────────────

export const OFFRES = ['preparation', 'inscription_seule'] as const
export type Offre = (typeof OFFRES)[number]

export const LIBELLES_OFFRES: Record<Offre, string> = {
  preparation: 'Préparation et aide à l’inscription',
  inscription_seule: 'Aide à l’inscription seulement (aucune préparation)',
}

/** Vrai si la fiche ne propose que l'aide à l'inscription : ni bouton, ni prix, ni contenu de préparation. */
export function inscriptionSeule(c: { offre?: Offre | null }): boolean {
  return c.offre === 'inscription_seule'
}

/** Ce que comprend l'aide à l'inscription, affiché sur les fiches qui ne proposent qu'elle. */
export const CONTENU_AIDE_INSCRIPTION = [
  'La liste des pièces à réunir, vérifiée avec vous',
  'La relecture de votre dossier avant l’envoi',
  'Le guide du portail officiel, étape par étape',
  'Le suivi de votre dossier et le rappel de la date limite sur WhatsApp',
]

export const ZONES = ['afrique_centrale', 'afrique_ouest', 'europe', 'etats_unis', 'monde'] as const
export type Zone = (typeof ZONES)[number]

export const LIBELLES_ZONES: Record<Zone, string> = {
  afrique_centrale: 'Afrique centrale',
  afrique_ouest: "Afrique de l'Ouest",
  europe: 'Europe',
  etats_unis: 'États-Unis',
  monde: 'Monde',
}

/** Couleurs des badges de zone (classes Tailwind complètes, pour la purge CSS). */
export const COULEURS_ZONES: Record<Zone, string> = {
  afrique_centrale: 'bg-emerald-100 text-emerald-800',
  afrique_ouest: 'bg-amber-100 text-amber-800',
  europe: 'bg-sky-100 text-sky-800',
  etats_unis: 'bg-indigo-100 text-indigo-800',
  monde: 'bg-violet-100 text-violet-800',
}

export const STATUTS = ['ouvert', 'prevu', 'a_confirmer', 'clos', 'permanent'] as const
export type Statut = (typeof STATUTS)[number]

export const LIBELLES_STATUTS: Record<Statut, string> = {
  ouvert: 'Inscriptions ouvertes',
  prevu: 'Prévu',
  a_confirmer: 'Dates à confirmer',
  clos: 'Clos',
  permanent: 'Toute l’année',
}

export const BESOINS = ['preparation', 'inscription', 'les_deux'] as const
export type Besoin = (typeof BESOINS)[number]

export const LIBELLES_BESOINS: Record<Besoin, string> = {
  preparation: 'La préparation en ligne',
  inscription: "L'aide à l'inscription au concours",
  les_deux: 'Les deux',
}

export const STATUTS_INSCRIPTION = ['nouvelle', 'contactee', 'inscrite_prepa', 'dossier_en_cours', 'inscrite_concours', 'abandon'] as const
export type StatutInscription = (typeof STATUTS_INSCRIPTION)[number]

export const LIBELLES_STATUTS_INSCRIPTION: Record<StatutInscription, string> = {
  nouvelle: 'Nouvelle',
  contactee: 'Contactée',
  inscrite_prepa: 'Inscrite en prépa',
  dossier_en_cours: 'Dossier en cours',
  inscrite_concours: 'Inscrite au concours',
  abandon: 'Abandon',
}

// ─── Fiche envoyée par l'agent ──────────────────────────────────────

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date AAAA-MM-JJ attendue')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Date invalide')
const texte = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null))
const url = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((v) => /^https?:\/\//i.test(v), 'URL http(s) attendue')
export const IMAGE_TYPES = ['affiche', 'logo'] as const
export type ImageType = (typeof IMAGE_TYPES)[number]

const liste = z.array(z.string().trim().min(1).max(300)).max(20).optional().default([])

/** Transforme un intitulé en slug d'URL (minuscules, sans accents). */
export function slugifier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

export const FicheAgentSchema = z
  .object({
    ref_agent: z
      .string()
      .trim()
      .regex(/^CC-\d{3,5}$/, 'ref_agent du type CC-001'),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(80)
      .optional(),
    famille: z.enum(FAMILLES),
    // Lue à la création seulement : ensuite, c'est l'équipe qui choisit.
    offre: z.enum(OFFRES).optional(),
    zone: z.enum(ZONES),
    intitule: z.string().trim().min(3).max(200),
    organisme: z.string().trim().min(2).max(200),
    resume: texte(600),
    nationalites: texte(400),
    conditions: texte(800),
    epreuves: texte(600),
    inscription_mode: texte(200),
    date_ouverture: date.optional().nullable(),
    date_limite: date.optional().nullable(),
    date_epreuve: date.optional().nullable(),
    // Absente : la date déjà connue du site est gardée.
    date_resultats: date.optional().nullable(),
    dates_note: texte(300),
    statut: z.enum(STATUTS),
    frais: texte(200),
    pieces: liste,
    etapes: liste,
    pieges: liste,
    // WHY: règle de Cléo — une date sans source n'entre pas dans le calendrier.
    url_officielle: url,
    source_secondaire: url.optional().nullable(),
    fiabilite: z.enum(['officiel', 'secondaire']).default('officiel'),
    date_verif: date,
    prepa_titre: texte(160),
    prepa_description: texte(600),
    priorite: z.enum(['P0', 'P1', 'P2', 'P3']).default('P2'),
    notes_internes: texte(1000),
    // Affiche officielle du concours, sinon logo de l'institution : copiée chez nous à la réception.
    image: z
      .object({
        url: url.refine((v) => v.startsWith('https://'), 'URL https attendue'),
        type: z.enum(IMAGE_TYPES),
        page: url.optional().nullable(),
      })
      .optional()
      .nullable(),
  })
  .transform((f) => ({ ...f, slug: f.slug ?? slugifier(f.intitule) }))

export type FicheAgent = z.output<typeof FicheAgentSchema>

export const LotAgentSchema = z.object({
  fiches: z.array(z.unknown()).min(1).max(100),
})

// ─── Fiches et échéances ────────────────────────────────────────────

export interface Concours {
  id: string
  slug: string
  famille: Famille
  /** Absente tant que la migration 20270113120000 n'est pas appliquée : vaut « preparation ». */
  offre?: Offre | null
  zone: Zone
  intitule: string
  organisme: string
  resume: string | null
  nationalites: string | null
  conditions: string | null
  epreuves: string | null
  inscription_mode: string | null
  date_ouverture: string | null
  date_limite: string | null
  date_epreuve: string | null
  dates_note: string | null
  statut: Statut
  frais: string | null
  pieces: string[]
  pieges: string[]
  url_officielle: string | null
  fiabilite: 'officiel' | 'secondaire'
  date_verif: string | null
  prepa_titre: string | null
  prepa_description: string | null
  prepa_prix_fcfa: number | null
  priorite: 'P0' | 'P1' | 'P2' | 'P3'
  mis_en_avant: boolean
  image_url: string | null
  image_type: ImageType | null
  prepa_video_url: string | null
  /** Couverture de la préparation rattachée ; ajoutée par lireConcoursAvecCouvertures. */
  couverture_prepa?: string | null
  /** Durées réelles de la préparation rattachée, en semaines (dureesPrepa) ; absentes ou nulles : grille 12 / 6. */
  durees_prepa?: DureesFormules | null
}

/** Durée de chaque formule d'une préparation, en semaines. */
export type DureesFormules = Record<Formule, number>

const JOUR = 86_400_000

/** Jours entre aujourd'hui (date ISO du jour) et une date ISO ; négatif si passée. */
export function joursAvant(dateIso: string, aujourdHui: string): number {
  return Math.round((Date.parse(`${dateIso}T00:00:00Z`) - Date.parse(`${aujourdHui}T00:00:00Z`)) / JOUR)
}

/** Date du jour à Libreville (UTC+1), au format AAAA-MM-JJ. */
export function aujourdhuiLibreville(maintenant: Date = new Date()): string {
  return new Date(maintenant.getTime() + 3_600_000).toISOString().slice(0, 10)
}

export interface Echeance {
  /** Date de la prochaine étape, ou null si aucune date future. */
  date: string | null
  quoi: 'ouverture' | 'cloture' | 'epreuve' | null
  jours: number | null
}

/**
 * Prochaine étape datée d'une fiche : ouverture à venir, sinon clôture à venir, sinon épreuve à venir.
 */
export function prochaineEcheance(c: Pick<Concours, 'date_ouverture' | 'date_limite' | 'date_epreuve'>, aujourdHui: string): Echeance {
  const candidats: Array<[string | null, Echeance['quoi']]> = [
    [c.date_ouverture, 'ouverture'],
    [c.date_limite, 'cloture'],
    [c.date_epreuve, 'epreuve'],
  ]
  for (const [d, quoi] of candidats) {
    if (d && joursAvant(d, aujourdHui) >= 0) return { date: d, quoi, jours: joursAvant(d, aujourdHui) }
  }
  return { date: null, quoi: null, jours: null }
}

export const LIBELLES_ECHEANCE: Record<NonNullable<Echeance['quoi']>, string> = {
  ouverture: 'Ouverture des inscriptions',
  cloture: 'Clôture des inscriptions',
  epreuve: 'Épreuve',
}

/**
 * Statut affiché : une fiche « ouverte » dont la date limite est passée est montrée close,
 * même si l'agent ne l'a pas encore mise à jour.
 */
export function statutAffiche(c: Pick<Concours, 'statut' | 'date_limite' | 'date_epreuve'>, aujourdHui: string): Statut {
  if (c.statut === 'permanent') return 'permanent'
  const fin = c.date_epreuve ?? c.date_limite
  if (c.statut !== 'clos' && fin && joursAvant(fin, aujourdHui) < 0) return 'clos'
  if (c.statut === 'ouvert' && c.date_limite && joursAvant(c.date_limite, aujourdHui) < 0) return 'clos'
  return c.statut
}

/**
 * Ordre du calendrier : d'abord les fiches datées par échéance la plus proche, puis les fiches
 * sans date (permanentes, puis à confirmer), puis les closes. À égalité, P0 avant P3.
 */
export function trierCalendrier<T extends Concours>(liste: T[], aujourdHui: string): T[] {
  const rang = (c: T) => {
    const s = statutAffiche(c, aujourdHui)
    if (s === 'clos') return 3
    if (prochaineEcheance(c, aujourdHui).date) return 0
    return s === 'permanent' ? 1 : 2
  }
  return [...liste].sort((a, b) => {
    const r = rang(a) - rang(b)
    if (r) return r
    const da = prochaineEcheance(a, aujourdHui).date ?? '9999'
    const db = prochaineEcheance(b, aujourdHui).date ?? '9999'
    if (da !== db) return da < db ? -1 : 1
    return a.priorite.localeCompare(b.priorite)
  })
}

/**
 * Les n prochaines dates du calendrier, toutes catégories confondues.
 * WHY: ordre strict des dates, sans tenir compte de « mis en avant », sinon « prochaine date » serait faux.
 */
export function prochainesEcheances<T extends Concours>(liste: T[], aujourdHui: string, n = 3): T[] {
  const dates = liste.filter((c) => statutAffiche(c, aujourdHui) !== 'clos' && prochaineEcheance(c, aujourdHui).date)
  return trierCalendrier(dates, aujourdHui).slice(0, n)
}

export interface EcheanceDatee<T> {
  concours: T
  date: string
  quoi: NonNullable<Echeance['quoi']>
  jours: number
}

/** Même jour, n mois plus tard ; le dernier jour du mois s'il est plus court (30 nov. + 3 mois = 28 févr.). */
export function ajouterMois(dateIso: string, mois: number): string {
  const [a, m, j] = dateIso.split('-').map(Number) as [number, number, number]
  const dernierJour = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate()
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(j, dernierJour))).toISOString().slice(0, 10)
}

/** Période couverte par la frise de l'accueil. */
export const MOIS_FRISE = 6

/**
 * Toutes les échéances des prochains mois, de la plus proche à la plus lointaine (frise de l'accueil).
 * WHY: une fiche peut y figurer plusieurs fois (ouverture puis clôture) ; une ouverture ne doit pas cacher la clôture.
 *
 * @example
 * echeancesSurMois(fiches, '2026-12-30') // du 30 décembre au 30 juin
 */
export function echeancesSurMois<T extends Concours>(liste: readonly T[], aujourdHui: string, mois = MOIS_FRISE): EcheanceDatee<T>[] {
  const fin = ajouterMois(aujourdHui, mois)
  return liste
    .filter((c) => statutAffiche(c, aujourdHui) !== 'clos')
    .flatMap((c) => {
      const dates: Array<[string | null, EcheanceDatee<T>['quoi']]> = [
        [c.date_ouverture, 'ouverture'],
        [c.date_limite, 'cloture'],
        [c.date_epreuve, 'epreuve'],
      ]
      return dates.flatMap(([date, quoi]) =>
        date && date >= aujourdHui && date <= fin ? [{ concours: c, date, quoi, jours: joursAvant(date, aujourdHui) }] : [],
      )
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.concours.priorite.localeCompare(b.concours.priorite))
}

/** Clé de mois (AAAA-MM) de la prochaine échéance, ou « sans-date ». */
export function cleMois(c: Pick<Concours, 'date_ouverture' | 'date_limite' | 'date_epreuve'>, aujourdHui: string): string {
  const d = prochaineEcheance(c, aujourdHui).date
  return d ? d.slice(0, 7) : 'sans-date'
}

// ─── Parcours de préparation ────────────────────────────────────────

export type Parcours = 'standard' | 'intensif' | 'commando' | 'derniere_ligne_droite' | 'session_suivante' | 'a_la_carte'

export const PARCOURS: Record<Parcours, { titre: string; description: string }> = {
  standard: {
    titre: 'Parcours standard',
    description: 'Test de niveau, tout le programme en modules hebdomadaires, 3 examens blancs, révisions.',
  },
  intensif: {
    titre: 'Parcours intensif',
    description: 'Programme classé par poids à l’examen, vos points faibles d’abord, un examen blanc par semaine.',
  },
  commando: {
    titre: 'Parcours commando',
    description: 'Seulement les thèmes qui rapportent le plus, technique d’examen, exercices quotidiens, 2 examens blancs.',
  },
  derniere_ligne_droite: {
    titre: 'Dernière ligne droite',
    description: 'Règles de l’épreuve, test technique, un examen blanc en conditions réelles et gestion du temps.',
  },
  session_suivante: {
    titre: 'Préparer la session suivante',
    description: 'Les inscriptions sont closes : on prépare sereinement la prochaine session.',
  },
  a_la_carte: {
    titre: 'À votre rythme',
    description: 'Examen disponible toute l’année : vous fixez la date, nous calons la préparation dessus.',
  },
}

/**
 * Parcours conseillé selon le temps restant avant l'épreuve (à défaut, avant la clôture).
 * ≥ 12 semaines : standard · 6–11 : intensif · 2–5 : commando · < 2 : dernière ligne droite.
 * Si la préparation annonce ses trois durées, la formule la plus longue qui tient encore, en commençant aujourd'hui.
 */
export function parcoursConseille(
  c: Pick<Concours, 'statut' | 'date_limite' | 'date_epreuve' | 'durees_prepa'>,
  aujourdHui: string,
): Parcours {
  const s = statutAffiche(c, aujourdHui)
  if (s === 'permanent') return 'a_la_carte'
  if (s === 'clos') return 'session_suivante'
  const cible = c.date_epreuve ?? c.date_limite
  if (!cible) return 'standard'
  const jours = joursAvant(cible, aujourdHui)
  if (c.durees_prepa) {
    const d = c.durees_prepa
    // WHY: +1, le jour du départ compte. Partir le lundi 11/01 pour une épreuve le dimanche 14/02 fait bien cinq semaines.
    return (['standard', 'intensif', 'commando'] as const).find((f) => jours + 1 >= d[f] * 7) ?? 'derniere_ligne_droite'
  }
  const semaines = Math.floor(jours / 7)
  if (semaines >= 12) return 'standard'
  if (semaines >= 6) return 'intensif'
  if (semaines >= 2) return 'commando'
  return 'derniere_ligne_droite'
}

// ─── Prix (grille de Franck, 17/12/2026, FCFA TTC) ───────────────────

/** Aide à l'inscription seule ; offerte avec une préparation. */
export const PRIX_INSCRIPTION_SEULE = 10_000
/** Prix plancher des formules courtes : moins on a de temps, plus l'accompagnement est serré. */
export const PRIX_PLANCHER: Partial<Record<Parcours, number>> = {
  intensif: 75_000,
  commando: 100_000,
  derniere_ligne_droite: 100_000,
}

/** Prix de la préparation pour un parcours, à partir du prix standard de la fiche (null = non affiché). */
export function prixParcours(prixStandard: number | null, parcours: Parcours): number | null {
  if (prixStandard === null) return null
  return Math.max(prixStandard, PRIX_PLANCHER[parcours] ?? 0)
}

/** Préparation à l'entretien d'un recrutement ou d'un stage (prix unique, quel que soit le temps restant). */
export const PRIX_PREPA_ENTRETIEN = 30_000

/** Ce que paie le candidat pour sa demande : inscription seule, ou préparation (inscription offerte). */
export function prixDemande(
  prixStandard: number | null,
  parcours: Parcours,
  besoin: Besoin,
  categorie: Categorie = 'concours',
): number | null {
  if (besoin === 'inscription') return PRIX_INSCRIPTION_SEULE
  if (selectionParEntretien(categorie)) return PRIX_PREPA_ENTRETIEN
  return prixParcours(prixStandard, parcours)
}

/** Libellé d'un besoin selon la catégorie de la fiche. */
export function libelleBesoin(besoin: Besoin, categorie: Categorie): string {
  if (besoin === 'les_deux') return 'Les deux'
  if (selectionParEntretien(categorie)) {
    return besoin === 'preparation' ? 'La préparation à l’entretien' : 'L’aide à la candidature (dossier, CV, lettre)'
  }
  if (categorie === 'bourse') {
    return besoin === 'preparation' ? 'La préparation du dossier et de l’entretien' : 'L’aide à la candidature'
  }
  if (categorie === 'certification') {
    return besoin === 'preparation' ? 'La préparation à l’examen' : 'L’aide à l’inscription à l’examen'
  }
  return LIBELLES_BESOINS[besoin]
}

/** Exercices de la préparation à l'entretien, affichés sur les fiches de recrutement et de stage. */
export const EXERCICES_ENTRETIEN = [
  'Plusieurs entretiens simulés, comme si vous passiez devant plusieurs recruteurs',
  'Des profils de recruteurs différents : RH, futur manager, jury technique',
  'Des questions qui changent à chaque entretien : parcours, motivation, mises en situation, questions pièges',
  'Des tests techniques du métier visé, corrigés comme ceux des recruteurs',
  'Un retour après chaque entretien, pour corriger vos réponses avant le vrai',
]

/** Grille affichée sur la fiche : une ligne par formule, la formule conseillée en premier plan. */
export const FORMULES_AFFICHEES: Array<{ parcours: Parcours; delai: string }> = [
  { parcours: 'standard', delai: '12 semaines ou plus' },
  { parcours: 'intensif', delai: '6 à 11 semaines' },
  { parcours: 'commando', delai: 'moins de 6 semaines' },
]

/**
 * Délai affiché devant chaque formule : celui de la grille, ou celui des durées réelles de la préparation.
 *
 * @example
 * formulesAffichees({ standard: 5, intensif: 3, commando: 2 })[1].delai // '3 à 4 semaines'
 */
export function formulesAffichees(durees?: DureesFormules | null): Array<{ parcours: Parcours; delai: string }> {
  if (!durees) return FORMULES_AFFICHEES
  const { standard: s, intensif: i } = durees
  const semaines = (n: number) => `${n} semaine${n > 1 ? 's' : ''}`
  return [
    { parcours: 'standard', delai: `${semaines(s)} ou plus` },
    { parcours: 'intensif', delai: s - 1 > i ? `${i} à ${semaines(s - 1)}` : semaines(i) },
    { parcours: 'commando', delai: `moins de ${semaines(i)}` },
  ]
}

export type Formule = 'standard' | 'intensif' | 'commando'

/** Formule retenue : celle choisie si elle existe, sinon celle de la grille pour le parcours conseillé. */
export function formuleRetenue(choisie: Formule | undefined, conseille: Parcours): Formule {
  return choisie ?? (formuleDeGrille(conseille) as Formule)
}

/** Formule de la grille qui correspond au parcours (dernière ligne droite = tarif commando, etc.). */
export function formuleDeGrille(p: Parcours): Parcours {
  if (p === 'derniere_ligne_droite') return 'commando'
  if (p === 'session_suivante' || p === 'a_la_carte') return 'standard'
  return p
}

// ─── Vidéo de présentation (16:9) ───────────────────────────────────

export type Video = { type: 'youtube' | 'vimeo'; src: string } | { type: 'fichier'; src: string }

/** Lecteur à utiliser pour une URL de vidéo : YouTube, Vimeo ou fichier MP4/WebM ; null si refusée. */
export function lecteurVideo(brute: string | null | undefined): Video | null {
  if (!brute) return null
  let u: URL
  try {
    u = new URL(brute.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:') return null
  const hote = u.hostname.replace(/^www\./, '').replace(/^m\./, '')
  const idYt = /^[\w-]{11}$/
  if (hote === 'youtu.be') {
    const id = u.pathname.slice(1)
    return idYt.test(id) ? { type: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}` } : null
  }
  if (hote === 'youtube.com' || hote === 'youtube-nocookie.com') {
    const id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] ?? ''
    return idYt.test(id) ? { type: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}` } : null
  }
  if (hote === 'vimeo.com' || hote === 'player.vimeo.com') {
    const id = u.pathname.match(/(\d{6,12})/)?.[1]
    return id ? { type: 'vimeo', src: `https://player.vimeo.com/video/${id}` } : null
  }
  if (/\.(mp4|webm)$/i.test(u.pathname)) return { type: 'fichier', src: u.toString() }
  return null
}

/** Jour et mois en toutes lettres, avec « 1er ». @example jourMois('2027-01-01') // '1er janvier' */
export function jourMois(iso: string): string {
  return new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    .replace(/^1 /, '1er ')
}

/** Date au format « 15 janvier 2027 ». */
export function dateLongue(dateIso: string): string {
  return new Date(`${dateIso}T12:00:00Z`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Libellé de mois « janvier 2027 » pour une clé AAAA-MM. */
export function libelleMois(cle: string): string {
  if (cle === 'sans-date') return 'Toute l’année et dates à confirmer'
  const d = new Date(`${cle}-15T12:00:00Z`).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return d.charAt(0).toUpperCase() + d.slice(1)
}

// ─── Demande d'inscription (formulaire public) ──────────────────────

export const DemandeSchema = z.object({
  concours_id: z.string().uuid(),
  nom: z.string().trim().min(2, 'Nom requis').max(120),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Email invalide').max(200)]).optional(),
  pays: z.string().trim().max(60).optional(),
  niveau: z.string().trim().max(120).optional(),
  besoin: z.enum(BESOINS),
  /** Formule choisie par le candidat (concours et certifications) ; à défaut, celle conseillée. */
  formule: z.enum(['standard', 'intensif', 'commando']).optional(),
  message: z.string().trim().max(1000).optional(),
})

// ─── Fiche créée à la main (admin) ──────────────────────────────────

const lignes = (max: number) =>
  z
    .string()
    .max(6000)
    .transform((v) => v.split('\n').map((l) => l.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(300, 'Une ligne dépasse 300 caractères')).max(max, `${max} lignes au maximum`))

/** Formulaire « Nouvelle fiche » : l'offre se choisit dès la création ; la fiche arrive en brouillon. */
export const NouvelleFicheSchema = z.object({
  intitule: z.string().trim().min(3, 'Nom requis').max(200),
  organisme: z.string().trim().min(2, 'Organisme requis').max(200),
  famille: z.enum(FAMILLES),
  zone: z.enum(ZONES),
  offre: z.enum(OFFRES),
  date_limite: z.union([z.literal('').transform(() => null), date]),
  url_officielle: z.union([z.literal('').transform(() => null), url]),
  resume: texte(600),
  conditions: texte(800),
  pieces: lignes(20),
})
export type NouvelleFiche = z.input<typeof NouvelleFicheSchema>
