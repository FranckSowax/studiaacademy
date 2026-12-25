import { z } from 'zod'
import { FAMILLES, LICENCES_IA, SUITES, ids } from './referentiels'

/** Minuscules, sans accents, espaces réduits : sert aux comparaisons et aux regroupements. */
export function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Identifiant du choix « Autre » du questionnaire : aucun département de la fiche ne peut le porter. */
export const DEPARTEMENT_AUTRE = 'autre'

/**
 * Identifiant de département lisible et unique dans la fiche.
 * WHY: « autre » est réservé — un département que le gérant nomme « Autre » recevrait sinon
 * l'identifiant du choix « Autre » du questionnaire, et ses réponses seraient comptées à part.
 */
export function idDepartement(label: string, pris: Set<string>): string {
  const base = normaliser(label).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'dept'
  let id = base
  for (let n = 2; pris.has(id) || id === DEPARTEMENT_AUTRE; n++) id = `${base}_${n}`
  pris.add(id)
  return id
}

const texte = (max: number) => z.string().trim().min(1).max(max)

const SaisieSchema = z.object({
  nom: texte(120),
  secteur: z.string(),
  activite: texte(120),
  ville: z.string().trim().max(80).optional().default(''),
  departements: z
    .array(z.object({ label: texte(60), famille: z.enum(ids(FAMILLES)), effectif: z.number().int().min(1).max(5000) }))
    .min(1)
    .max(12),
  suite: z.enum(ids(SUITES)),
  licence_ia: z.enum(ids(LICENCES_IA)),
  logiciels: z.string().trim().max(200).optional().default(''),
  contact: z.object({
    nom: texte(120),
    email: z.string().trim().toLowerCase().email().max(160),
    telephone: z.string().trim().min(6).max(30),
  }),
})

export type SaisieFiche = z.input<typeof SaisieSchema>

/**
 * Fiche d'un prospect : effectifs, e-mail et téléphone peuvent être inconnus (null).
 * WHY: schéma à part. Le formulaire public continue d'exiger ces trois informations.
 */
const SaisieProspectSchema = SaisieSchema.extend({
  departements: z
    .array(z.object({ label: texte(60), famille: z.enum(ids(FAMILLES)), effectif: z.number().int().min(1).max(5000).nullable() }))
    .min(1)
    .max(12),
  contact: z.object({
    nom: texte(120),
    email: z.string().trim().toLowerCase().email().max(160).nullable(),
    telephone: z.string().trim().min(6).max(30).nullable(),
  }),
})
export type SaisieFicheProspect = z.input<typeof SaisieProspectSchema>

/** `null` : information inconnue, à afficher « — » et à ne jamais remplacer par une estimation. */
export interface Fiche extends Omit<z.output<typeof SaisieProspectSchema>, 'departements'> {
  departements: { id: string; label: string; famille: (typeof FAMILLES)[number]['id']; effectif: number | null }[]
}

/** Vrai si l'effectif de chaque département est connu : condition des propositions de formation. */
export const effectifsConnus = (fiche: Pick<Fiche, 'departements'>) => fiche.departements.every((d) => typeof d.effectif === 'number')

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * La valeur lue en base a-t-elle la forme minimale d'une fiche : un nom et des départements
 * identifiés ? WHY: la colonne est du JSON libre ; le questionnaire public ne doit jamais
 * lever d'exception sur une ligne abîmée, il la traite comme un questionnaire fermé.
 *
 * @example
 * if (!ficheLisible(ligne.fiche)) return { etat: 'ferme' }
 */
export function ficheLisible(v: unknown): v is Fiche {
  return (
    estObjet(v) &&
    typeof v.nom === 'string' &&
    Array.isArray(v.departements) &&
    v.departements.every((d) => estObjet(d) && typeof d.id === 'string' && typeof d.label === 'string')
  )
}

/**
 * Valide la fiche saisie par le gérant et attribue un identifiant à chaque département.
 *
 * @example
 * const lu = lireFiche(saisie, SECTEURS.map((s) => s.slug))
 * if (lu.ok) enregistrer(lu.fiche)
 */
export function lireFiche(saisie: unknown, secteurs: string[]): LectureFiche {
  return lireAvec(SaisieSchema, saisie, secteurs)
}

/**
 * Même contrôle pour une entreprise prospectée, dont l'effectif, l'e-mail et le téléphone peuvent être null.
 *
 * @example
 * lireFicheProspect({ …, contact: { nom: 'Awa Test', email: null, telephone: null } }, SLUGS_SECTEURS_DIAGNOSTIC)
 */
export function lireFicheProspect(saisie: unknown, secteurs: string[]): LectureFiche {
  return lireAvec(SaisieProspectSchema, saisie, secteurs)
}

type LectureFiche = { ok: true; fiche: Fiche } | { ok: false; error: string }

function lireAvec(schema: typeof SaisieSchema | typeof SaisieProspectSchema, saisie: unknown, secteurs: string[]): LectureFiche {
  const lu = schema.safeParse(saisie)
  if (!lu.success) return { ok: false, error: 'Vérifiez les champs du formulaire.' }
  if (!secteurs.includes(lu.data.secteur)) return { ok: false, error: 'Choisissez un secteur dans la liste.' }
  const noms = lu.data.departements.map((d) => normaliser(d.label))
  if (new Set(noms).size !== noms.length) return { ok: false, error: 'Deux départements portent le même nom.' }
  const pris = new Set<string>()
  return {
    ok: true,
    fiche: { ...lu.data, departements: lu.data.departements.map((d) => ({ id: idDepartement(d.label, pris), ...d })) },
  }
}
