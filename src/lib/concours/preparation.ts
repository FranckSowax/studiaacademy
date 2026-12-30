import type { SupabaseClient } from '@supabase/supabase-js'
import type { DureesFormules, Formule } from './regles'

/**
 * Préparation en ligne rattachée à une fiche concours.
 *
 * Une préparation n'a qu'une page publique : la fiche /concours/<slug>. La formation
 * (catégorie « Préparations concours & recrutements ») porte `concours_id` et
 * `formule_concours` (migration 20261231150000_formations_concours.sql) ; la fiche
 * concours reprend son contenu et /formations/en-ligne/<slug> y renvoie.
 */

export const FORMULES: readonly Formule[] = ['standard', 'intensif', 'commando']

export const LIBELLES_FORMULES: Record<Formule, string> = {
  standard: 'Standard',
  intensif: 'Intensif',
  commando: 'Commando',
}

export function estFormule(valeur: unknown): valeur is Formule {
  return typeof valeur === 'string' && (FORMULES as readonly string[]).includes(valeur)
}

/** Colonnes d'une formation utiles à la fiche concours. */
export interface PrepaLiee {
  id: string
  slug: string
  titre: string
  sous_titre: string | null
  description: string | null
  objectifs: string[] | null
  prerequis: string[] | null
  intro_video_url: string | null
  cover_image: string | null
  prix_fcfa: number | null
  duree_estimee: string | null
  niveau: string | null
  live_code: string | null
  formule_concours: string | null
}

const COLONNES_PREPA =
  'id, slug, titre, sous_titre, description, objectifs, prerequis, intro_video_url, cover_image, prix_fcfa, duree_estimee, niveau, live_code, formule_concours'

/** Ce que la fiche concours affiche de la préparation : ses propres champs d'abord, la formation ensuite. */
export interface PrepaFusionnee {
  /** Formation de référence : la Standard, sinon la première formule publiée. */
  principale: PrepaLiee
  titre: string
  description: string | null
  videoUrl: string | null
  /** Couverture de la Standard, sinon d'une autre formule : la même que sur la galerie de l'accueil. */
  cover: string | null
  objectifs: string[]
  prerequis: string[]
  /** Formules publiées, dans l'ordre Standard, Intensif, Commando. */
  formules: Array<{ formule: Formule; prepa: PrepaLiee }>
}

/**
 * Fusionne la fiche concours et les formations qui lui sont rattachées.
 * Un champ rempli sur la fiche concours (titre, description, vidéo) l'emporte ;
 * sinon on reprend celui de la formation Standard. null s'il n'y a aucune formation.
 *
 * @example
 * fusionnerPrepa({ prepa_titre: null, ... }, [standard, commando]).titre // titre de la Standard
 */
export function fusionnerPrepa(
  c: { intitule: string; prepa_titre: string | null; prepa_description: string | null; prepa_video_url?: string | null },
  prepas: readonly PrepaLiee[],
): PrepaFusionnee | null {
  const formules = FORMULES.flatMap((formule) => {
    const prepa = prepas.find((p) => (p.formule_concours ?? 'standard') === formule)
    return prepa ? [{ formule, prepa }] : []
  })
  const principale = formules[0]?.prepa ?? prepas[0]
  if (!principale) return null
  const texte = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)
  return {
    principale,
    titre: texte(c.prepa_titre) ?? texte(principale.titre) ?? `Préparer : ${c.intitule}`,
    description: texte(c.prepa_description) ?? texte(principale.description) ?? texte(principale.sous_titre),
    videoUrl: texte(c.prepa_video_url) ?? texte(principale.intro_video_url),
    cover: [principale, ...formules.map((f) => f.prepa)].map((p) => texte(p.cover_image)).find(Boolean) ?? null,
    objectifs: (principale.objectifs ?? []).filter(Boolean),
    prerequis: (principale.prerequis ?? []).filter(Boolean),
    formules,
  }
}

/**
 * Formations publiées rattachées à une fiche concours. Liste vide en cas d'erreur
 * (migration pas encore appliquée) : la fiche s'affiche alors comme avant.
 */
export async function lirePrepasConcours(db: SupabaseClient, concoursId: string): Promise<PrepaLiee[]> {
  const { data, error } = await db
    .from('formations')
    .select(COLONNES_PREPA)
    .eq('concours_id', concoursId)
    .eq('is_published', true)
    .order('ordre', { ascending: true })
  if (error) return []
  return (data ?? []) as unknown as PrepaLiee[]
}

/** Leçons de la formation (programme affiché sur la fiche) ; vide en cas d'erreur. */
export async function lireProgrammePrepa(
  db: SupabaseClient,
  formationId: string,
): Promise<Array<{ id: string; titre: string; duree_minutes: number | null }>> {
  const { data, error } = await db
    .from('formation_lessons')
    .select('id, titre, duree_minutes')
    .eq('formation_id', formationId)
    .order('ordre', { ascending: true })
  if (error) return []
  return (data ?? []) as Array<{ id: string; titre: string; duree_minutes: number | null }>
}

/** Slug de la fiche concours publiée à laquelle renvoie une formation ; null sinon. */
export async function ficheConcoursDeFormation(db: SupabaseClient, concoursId: string | null | undefined): Promise<string | null> {
  if (!concoursId) return null
  const { data, error } = await db.from('concours').select('slug').eq('id', concoursId).eq('publie', true).maybeSingle()
  if (error || !data) return null
  return (data as { slug: string }).slug
}

/**
 * Formation à ouvrir pour une formule payée : celle de la formule, sinon la
 * Standard (mêmes séances, autre rythme), sinon la première publiée ; null sans formation.
 *
 * @example
 * choisirFormationPrepa([standard], 'commando') // standard
 */
export function choisirFormationPrepa(prepas: readonly PrepaLiee[], formule: Formule): PrepaLiee | null {
  const de = (f: Formule) => prepas.find((p) => (p.formule_concours ?? 'standard') === f)
  return de(formule) ?? de('standard') ?? prepas[0] ?? null
}

/** Durée par défaut de chaque formule, quand elle n'a pas sa propre formation (rythme des prépas Studia). */
export const DUREES_FORMULES: Record<Formule, string> = {
  standard: '12 semaines',
  intensif: '6 semaines',
  commando: '4 semaines',
}

/**
 * Durée affichée d'une formule : celle de sa formation, sinon celle que la formation
 * Standard annonce pour elle, sinon la durée par défaut.
 *
 * WHY: une seule formation (Standard) est créée par prépa, mais la durée suit le contenu réel.
 * Son champ « Durée estimée » peut donc donner les trois, séparées par « · » ou « ; ».
 *
 * @example
 * dureeFormule('standard', { duree_estimee: 'Standard : 12 semaines' }) // '12 semaines'
 * dureeFormule('commando', null, { duree_estimee: 'Standard : 5 semaines · Commando : 2 semaines' }) // '2 semaines'
 */
export function dureeFormule(
  formule: Formule,
  prepa?: Pick<PrepaLiee, 'duree_estimee'> | null,
  standard?: Pick<PrepaLiee, 'duree_estimee'> | null,
): string {
  const propre = prepa?.duree_estimee?.trim()
  const annoncee = dureeAnnoncee(formule, propre) ?? dureeAnnoncee(formule, standard?.duree_estimee)
  if (annoncee) return annoncee
  // Un texte qui nomme d'autres formules mais pas celle-ci ne dit rien de sa durée.
  const autres = FORMULES.some((f) => f !== formule && dureeAnnoncee(f, propre))
  return propre && !autres && !dureeVide(formule, propre) ? propre : DUREES_FORMULES[formule]
}

/**
 * Durées réelles des trois formules, en semaines ; null si l'une n'est pas annoncée
 * (prépas antérieures : la grille 12 / 6 s'applique alors).
 *
 * @example
 * dureesPrepa([{ formule_concours: 'standard', duree_estimee: 'Standard : 5 semaines · Intensif : 3 semaines · Commando : 2 semaines' }])
 * // { standard: 5, intensif: 3, commando: 2 }
 */
export function dureesPrepa(prepas: ReadonlyArray<Pick<PrepaLiee, 'formule_concours' | 'duree_estimee'>>): DureesFormules | null {
  const de = (f: Formule) => prepas.find((p) => (p.formule_concours ?? 'standard') === f)?.duree_estimee
  const semaines = (f: Formule): number | null => {
    const texte = dureeAnnoncee(f, de(f)) ?? dureeAnnoncee(f, de('standard')) ?? de(f)
    const n = Number(texte?.trim().match(/^(\d+)\s*semaines?\b/i)?.[1])
    return n > 0 ? n : null
  }
  const [standard, intensif, commando] = FORMULES.map(semaines)
  // Une durée illisible ou un ordre incohérent : mieux vaut la grille qu'un mauvais conseil, qui fixe aussi le prix.
  if (!standard || !intensif || !commando || standard <= intensif || intensif <= commando) return null
  return { standard, intensif, commando }
}

/** Durée que le texte annonce pour la formule (« Intensif : 3 semaines ») ; null s'il ne la nomme pas. */
function dureeAnnoncee(formule: Formule, texte?: string | null): string | null {
  for (const morceau of (texte ?? '').split(/[·;]/)) {
    const m = morceau.trim().match(new RegExp(`^${LIBELLES_FORMULES[formule]}\\s*:\\s*(.+)$`, 'i'))
    if (m?.[1]) return m[1].trim()
  }
  return null
}

/** « Standard : » sans durée derrière. */
function dureeVide(formule: Formule, texte: string): boolean {
  return new RegExp(`^${LIBELLES_FORMULES[formule]}\\s*:\\s*$`, 'i').test(texte)
}
