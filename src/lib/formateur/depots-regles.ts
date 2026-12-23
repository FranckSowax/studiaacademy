// ============================================
// Dépôt de formations par les formateurs — règles pures (sans E/S)
// ============================================
// Partagées par la page publique /formateurs, le suivi du dossier, l'Admin
// (/admin/formateurs/depots) et l'API de l'agent formateurs.

import { z } from 'zod'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { MONTANT_MAX } from './remuneration-regles'

export const STATUTS_DEPOT = [
  'recu',
  'etude',
  'entretien',
  'accord_propose',
  'accord_accepte',
  'preparation',
  'relecture',
  'valide',
  'en_ligne',
  'refuse',
  'retire',
] as const
export type StatutDepot = (typeof STATUTS_DEPOT)[number]

export const LIBELLES_STATUT_DEPOT: Record<StatutDepot, string> = {
  recu: 'Reçu',
  etude: 'En étude',
  entretien: 'Entretien prévu',
  accord_propose: 'Protocole à signer',
  accord_accepte: 'Protocole signé',
  preparation: 'En préparation',
  relecture: 'Relecture du formateur',
  valide: 'Validé par le formateur',
  en_ligne: 'En vente',
  refuse: 'Refusé',
  retire: 'Retiré de la vente',
}

export const FORMULES_DEPOT = ['telle_quelle', 'interactive'] as const
export type FormuleDepot = (typeof FORMULES_DEPOT)[number]

export const LIBELLES_FORMULE: Record<FormuleDepot, { titre: string; texte: string }> = {
  telle_quelle: {
    titre: 'Ma formation telle quelle',
    texte: 'Vous gardez votre contenu et votre déroulé, et vous donnez vos cours avec Studia Live.',
  },
  interactive: {
    titre: 'Ma formation, en version interactive',
    texte: 'À partir de vos supports, l’équipe Studia prépare des leçons, des quiz et des exercices interactifs. Vous corrigez et vous validez.',
  },
}

export const MODALITES_DEPOT = ['en_ligne', 'presentiel'] as const
export type ModaliteDepot = (typeof MODALITES_DEPOT)[number]

export const LIBELLES_MODALITE: Record<ModaliteDepot, string> = {
  en_ligne: 'En ligne',
  presentiel: 'En présentiel, dans les locaux de Studia',
}

/** Garantie donnée au formateur : même texte sur la page publique, le suivi et le protocole. */
export const GARANTIE_DROITS = 'Votre formation reste votre propriété. Studia n’en est que le distributeur.'

/** Adresse de l'entretien et des cours en présentiel. */
export const ADRESSE_STUDIA = 'Haut de Gué-Gué, Libreville'

export type LocauxMode = 'inclus' | 'payant' | 'sans_objet'

/** Les étapes annoncées au formateur, dans l'ordre : page publique et suivi du dossier. */
export const ETAPES_FORMATEUR: { titre: string; texte: string }[] = [
  { titre: 'Vous décrivez votre formation', texte: 'Le sujet, le public, la durée. Aucun fichier à envoyer, aucun compte à créer.' },
  { titre: 'On se rencontre à Libreville', texte: 'Un entretien dans nos locaux, au Haut de Gué-Gué, pour parler de votre formation et de vos conditions.' },
  { titre: 'On signe un protocole d’accord', texte: 'Il vous garantit les pleins droits sur votre formation, et fixe le prix et votre part.' },
  { titre: 'Vous transmettez vos supports', texte: 'Seulement après la signature. Studia crée alors la version interactive.' },
  { titre: 'Vous corrigez et vous validez', texte: 'Vous relisez la version interactive et demandez vos corrections. Rien n’est en ligne sans votre accord.' },
]

/**
 * Étape en cours (0 à 4) d'un dossier, 5 quand toutes sont faites ; null s'il est refusé ou retiré.
 *
 * @example
 * etapeDuStatut('accord_propose') // 2
 */
export function etapeDuStatut(statut: StatutDepot): number | null {
  const etapes: Record<StatutDepot, number | null> = {
    recu: 1,
    etude: 1,
    entretien: 1,
    accord_propose: 2,
    accord_accepte: 3,
    preparation: 3,
    relecture: 4,
    valide: 5,
    en_ligne: 5,
    refuse: null,
    retire: null,
  }
  return etapes[statut]
}

const TRANSITIONS: Record<StatutDepot, readonly StatutDepot[]> = {
  recu: ['etude', 'entretien', 'refuse'],
  etude: ['entretien', 'accord_propose', 'refuse'],
  entretien: ['entretien', 'accord_propose', 'etude', 'refuse'],
  accord_propose: ['accord_propose', 'accord_accepte', 'etude', 'refuse'],
  accord_accepte: ['preparation', 'accord_propose', 'retire'],
  preparation: ['relecture', 'accord_propose', 'retire'],
  relecture: ['valide', 'preparation', 'retire'],
  valide: ['en_ligne', 'preparation', 'retire'],
  en_ligne: ['retire'],
  refuse: ['etude'],
  retire: ['preparation'],
}

/** Le protocole est signé : c'est seulement là que le formateur transmet ses supports. */
export const SUPPORTS_OUVERTS: readonly StatutDepot[] = ['accord_accepte', 'preparation', 'relecture']

/**
 * Le dossier peut-il passer de `de` à `vers` ? Une formation en vente ne
 * change pas de conditions : il faut d'abord la retirer.
 *
 * @example
 * transitionDepotPermise('etude', 'en_ligne') // false
 */
export function transitionDepotPermise(de: StatutDepot, vers: StatutDepot): boolean {
  return TRANSITIONS[de].includes(vers)
}

export const estStatutDepot = (v: unknown): v is StatutDepot => (STATUTS_DEPOT as readonly unknown[]).includes(v)

/** Étapes où un message du formateur (changement, corrections) attend une réponse. */
const AVEC_RETOUR: readonly StatutDepot[] = ['etude', 'preparation']

/** Le dossier attend un geste de l'équipe (compteur du menu et filtre « À traiter »). */
export function estATraiter(d: { statut: StatutDepot; retour_formateur: string | null }): boolean {
  return ['recu', 'accord_accepte', 'valide'].includes(d.statut) || (AVEC_RETOUR.includes(d.statut) && d.retour_formateur !== null)
}

/**
 * Date d'entretien saisie dans l'Admin (heure de Libreville, UTC+1 toute
 * l'année), ou null si elle est illisible ou passée.
 *
 * @example
 * lireDateEntretien('2027-01-12T10:00', new Date('2027-01-01')) // '2027-01-12T09:00:00.000Z'
 */
export function lireDateEntretien(valeur: unknown, maintenant: Date): string | null {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valeur)) return null
  const date = new Date(`${valeur}:00+01:00`)
  return Number.isNaN(date.getTime()) || date <= maintenant ? null : date.toISOString()
}

/**
 * Date de signature du protocole (jour), ou null si elle est illisible ou à venir.
 *
 * @example
 * lireDateSignature('2027-01-12', '2027-01-12') // '2027-01-12T11:00:00.000Z'
 */
export function lireDateSignature(valeur: unknown, aujourdhui: string): string | null {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur) || valeur > aujourdhui) return null
  const date = new Date(`${valeur}T12:00:00+01:00`)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/**
 * Canal de campagne (`?src=`) : minuscules, chiffres et tirets, 40 caractères ; null sinon.
 *
 * @example
 * lireSrc('LinkedIn') // 'linkedin'
 */
export function lireSrc(valeur: unknown): string | null {
  const v = typeof valeur === 'string' ? valeur.trim().toLowerCase() : ''
  return /^[a-z0-9-]{1,40}$/.test(v) ? v : null
}

const JETON = /^[A-Za-z0-9_-]{32,64}$/
export const estJeton = (v: unknown): v is string => typeof v === 'string' && JETON.test(v)

// ---------- Formulaire public ----------

const facultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null)

/** « 25 000 » → 25000 ; vide → null ; illisible → erreur. */
const montantFacultatif = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const chiffres = (v ?? '').replace(/\s/g, '')
    if (!chiffres) return null
    const n = Number(chiffres)
    if (!/^\d+$/.test(chiffres) || n < 1 || n > MONTANT_MAX) {
      ctx.addIssue({ code: 'custom', message: 'Prix souhaité invalide : un nombre entier en FCFA.' })
      return z.NEVER
    }
    return n
  })

export const DepotSchema = z.object({
  nom: z.string().trim().min(1, 'Indiquez votre nom.').max(120),
  telephone: z.string().transform((v) => normalizePhone(v)).refine(isValidPhone, 'Numéro WhatsApp invalide.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Adresse e-mail invalide.')
    .optional()
    .transform((v) => v || null),
  ville: facultatif(120),
  presentation: facultatif(1500),
  titre: z.string().trim().min(1, 'Indiquez le titre de votre formation.').max(160),
  domaine: facultatif(80),
  description: z.string().trim().min(30, 'Décrivez votre formation en quelques phrases (30 caractères au moins).').max(4000),
  public_vise: facultatif(300),
  duree: facultatif(80),
  disponibilites: facultatif(300),
  prix_souhaite_fcfa: montantFacultatif,
  formule: z.enum(FORMULES_DEPOT, { error: 'Choisissez une formule.' }),
  modalites: z
    .array(z.enum(MODALITES_DEPOT))
    .min(1, 'Choisissez au moins une façon de donner vos cours.')
    .transform((v) => [...new Set(v)]),
  lien_support: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https?:\/\/\S+$/.test(v), 'Le lien doit commencer par https://')
    .optional()
    .transform((v) => v || null),
  droits: z.literal(true, { error: 'Confirmez que vous avez les droits sur cette formation.' }),
  src: z.unknown().transform(lireSrc),
})
export type SaisieDepot = z.input<typeof DepotSchema>

// ---------- Documents ----------

export const BUCKET_DEPOTS = 'formateur-depots'
export const DOCUMENTS_MAX = 5
export const DOCUMENT_TAILLE_MAX = 50 * 1024 * 1024
/** Types acceptés, par extension : mêmes valeurs que le bucket. */
export const TYPES_DOCUMENTS: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}
export const ACCEPT_DOCUMENTS = Object.keys(TYPES_DOCUMENTS)
  .map((e) => `.${e}`)
  .join(',')

export const extensionDe = (nom: string) => nom.split('.').pop()?.toLowerCase() ?? ''

/**
 * Refus à afficher pour un lot de fichiers, ou null s'il est accepté.
 * `dejaRecus` : documents déjà dans le dossier.
 *
 * @example
 * refusDocuments([{ nom: 'cours.exe', taille: 10 }], 0) // '« cours.exe » : …'
 */
export function refusDocuments(fichiers: { nom: string; taille: number }[], dejaRecus: number): string | null {
  if (fichiers.length === 0) return 'Ajoutez au moins un fichier.'
  if (fichiers.length + dejaRecus > DOCUMENTS_MAX) return `${DOCUMENTS_MAX} fichiers au maximum par dossier.`
  for (const f of fichiers) {
    if (!(extensionDe(f.nom) in TYPES_DOCUMENTS)) return `« ${f.nom} » : envoyez un fichier PDF, Word (.docx), PowerPoint (.pptx), JPG ou PNG.`
    if (!(f.taille > 0)) return `« ${f.nom} » est vide.`
    if (f.taille > DOCUMENT_TAILLE_MAX) return `« ${f.nom} » dépasse 50 Mo.`
  }
  return null
}

// ---------- Conditions et accord ----------

export interface ConditionsFormateur {
  part_en_ligne_pct: number | null
  part_presentiel_pct: number | null
  locaux_mode: 'inclus' | 'payant' | null
  locaux_tarif_fcfa: number | null
  locaux_precision: string | null
  versement: string | null
  afficher_public: boolean
}

export const CONDITIONS_VIDES: ConditionsFormateur = {
  part_en_ligne_pct: null,
  part_presentiel_pct: null,
  locaux_mode: null,
  locaux_tarif_fcfa: null,
  locaux_precision: null,
  versement: null,
  afficher_public: false,
}

type Lu<T> = { ok: true; valeur: T } | { ok: false; error: string }

function lireEntier(v: string, min: number, max: number, erreur: string): Lu<number | null> {
  const chiffres = v.replace(/\s/g, '')
  if (!chiffres) return { ok: true, valeur: null }
  const n = Number(chiffres)
  return /^\d+$/.test(chiffres) && n >= min && n <= max ? { ok: true, valeur: n } : { ok: false, error: erreur }
}

const ERREUR_PART = 'La part du formateur est un nombre entier de 1 à 100 %.'
const ERREUR_TARIF = 'Indiquez le tarif des locaux en FCFA (nombre entier).'

export interface SaisieConditions {
  partEnLigne: string
  partPresentiel: string
  locauxMode: string
  locauxTarif: string
  locauxPrecision: string
  versement: string
  afficherPublic: boolean
}

/** Conditions par défaut : chaque champ peut rester vide (« pas encore décidé »). */
export function validerConditions(s: SaisieConditions): Lu<ConditionsFormateur> {
  const enLigne = lireEntier(s.partEnLigne, 1, 100, ERREUR_PART)
  if (!enLigne.ok) return enLigne
  const presentiel = lireEntier(s.partPresentiel, 1, 100, ERREUR_PART)
  if (!presentiel.ok) return presentiel
  const mode = s.locauxMode === 'inclus' || s.locauxMode === 'payant' ? s.locauxMode : null
  const tarif = lireEntier(mode === 'payant' ? s.locauxTarif : '', 1, MONTANT_MAX, ERREUR_TARIF)
  if (!tarif.ok) return tarif
  return {
    ok: true,
    valeur: {
      part_en_ligne_pct: enLigne.valeur,
      part_presentiel_pct: presentiel.valeur,
      locaux_mode: mode,
      locaux_tarif_fcfa: tarif.valeur,
      locaux_precision: s.locauxPrecision.trim().slice(0, 300) || null,
      versement: s.versement.trim().slice(0, 300) || null,
      afficher_public: s.afficherPublic === true,
    },
  }
}

export interface SaisieAccord {
  prix: string
  partEnLigne: string
  partPresentiel: string
  locauxMode: string
  locauxTarif: string
  precisions: string
}

export interface Accord {
  prix_vente_fcfa: number
  /** Part sur les ventes en ligne ; null si la formation n'est pas prévue en ligne. */
  part_en_ligne_pct: number | null
  /** Part sur les places en salle ; null si aucun présentiel n'est prévu. */
  part_presentiel_pct: number | null
  locaux_mode: LocauxMode
  locaux_tarif_fcfa: number | null
  accord_precisions: string | null
}

/**
 * Conditions écrites dans le protocole : prix, locaux et part de chaque modalité prévue
 * sont obligatoires.
 *
 * @example
 * validerAccord({ prix: '25 000', partEnLigne: '50', partPresentiel: '', locauxMode: 'sans_objet', locauxTarif: '', precisions: '' }, ['en_ligne']).ok // true
 */
export function validerAccord(s: SaisieAccord, modalites: ModaliteDepot[]): Lu<Accord> {
  const prix = lireEntier(s.prix, 1, MONTANT_MAX, 'Prix de vente invalide : un nombre entier en FCFA.')
  if (!prix.ok) return prix
  if (prix.valeur === null) return { ok: false, error: 'Indiquez le prix de vente.' }
  const enLigne = lireEntier(s.partEnLigne, 1, 100, ERREUR_PART)
  if (!enLigne.ok) return enLigne
  if (enLigne.valeur === null && modalites.includes('en_ligne')) return { ok: false, error: 'Indiquez la part du formateur sur les ventes en ligne.' }
  const presentiel = lireEntier(s.partPresentiel, 1, 100, ERREUR_PART)
  if (!presentiel.ok) return presentiel
  if (presentiel.valeur === null && modalites.includes('presentiel')) return { ok: false, error: 'Indiquez la part du formateur en présentiel.' }
  if (s.locauxMode !== 'inclus' && s.locauxMode !== 'payant' && s.locauxMode !== 'sans_objet') {
    return { ok: false, error: 'Précisez l’usage des locaux.' }
  }
  const tarif = lireEntier(s.locauxMode === 'payant' ? s.locauxTarif : '', 1, MONTANT_MAX, ERREUR_TARIF)
  if (!tarif.ok) return tarif
  if (s.locauxMode === 'payant' && tarif.valeur === null) return { ok: false, error: ERREUR_TARIF }
  return {
    ok: true,
    valeur: {
      prix_vente_fcfa: prix.valeur,
      part_en_ligne_pct: enLigne.valeur,
      part_presentiel_pct: presentiel.valeur,
      locaux_mode: s.locauxMode,
      locaux_tarif_fcfa: tarif.valeur,
      accord_precisions: s.precisions.trim().slice(0, 1500) || null,
    },
  }
}

/**
 * Parts d'un accord en une phrase, pour l'historique.
 *
 * @example
 * texteParts({ part_en_ligne_pct: 50, part_presentiel_pct: null }) // 'part du formateur : 50 % en ligne'
 */
export function texteParts(a: { part_en_ligne_pct: number | null; part_presentiel_pct: number | null }): string {
  const parts = [
    a.part_en_ligne_pct === null ? null : `${a.part_en_ligne_pct} % en ligne`,
    a.part_presentiel_pct === null ? null : `${a.part_presentiel_pct} % en présentiel`,
  ].filter(Boolean)
  return `part du formateur : ${parts.join(', ')}`
}

/**
 * Part du formateur sur un montant, en FCFA entiers (arrondie à l'inférieur).
 *
 * @example
 * partFormateur(25000, 60) // 15000
 */
export const partFormateur = (montant: number, pct: number) => Math.floor((montant * pct) / 100)

interface PretAVendre {
  modalites: ModaliteDepot[]
  formationId: string | null
  lecons: number
  liveCode: string | null
}

/**
 * Ce qui empêche d'envoyer la version au formateur, ou null si elle peut l'être.
 * Un `lien` remplace les leçons quand la version est ailleurs.
 */
export function blocageRelecture(d: PretAVendre & { lien: string | null }): string | null {
  if (!d.formationId) return 'Créez d’abord la fiche de la formation.'
  if (d.lien || d.lecons > 0) return null
  if (d.liveCode) return 'Cette formation est sur Studia Live : indiquez le lien de la version à relire.'
  return d.modalites.includes('en_ligne') ? 'La formation n’a encore aucune leçon : ajoutez son contenu, ou le lien de la version à relire.' : null
}

/**
 * Ce qui empêche la mise en vente, ou null si tout est prêt.
 * WHY: une formation donnée seulement en présentiel se vend par ses dates ;
 * publier sa fiche en ligne vendrait un cours vide.
 */
export function blocageMiseEnVente(d: PretAVendre & { statut: StatutDepot; datesPubliees: number }): string | null {
  if (!transitionDepotPermise(d.statut, 'en_ligne')) return 'Le formateur doit d’abord valider la mise en ligne.'
  if (!d.formationId) return 'Créez d’abord la fiche de la formation.'
  if (d.modalites.includes('en_ligne')) {
    return d.lecons > 0 || d.liveCode ? null : 'La formation n’a encore ni leçon ni code Studia Live : ajoutez son contenu avant de la vendre en ligne.'
  }
  return d.datesPubliees > 0 ? null : 'Programmez et publiez au moins une date en présentiel.'
}

// ---------- API de l'agent formateurs ----------

/** Seul changement d'étape permis à l'agent : prendre un dossier reçu en étude. */
export const ActionAgentSchema = z
  .object({
    note: z.string().trim().min(1).max(2000).optional(),
    etude: z
      .object({
        avis: z.string().trim().min(1).max(2000),
        points_a_completer: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
        reponse_proposee: z.string().trim().max(2000).optional(),
      })
      .optional(),
    statut: z.literal('etude').optional(),
  })
  .strict()
  .refine((v) => v.note || v.etude || v.statut, 'Rien à enregistrer.')
export type ActionAgent = z.output<typeof ActionAgentSchema>
export type FicheEtude = NonNullable<ActionAgent['etude']>
