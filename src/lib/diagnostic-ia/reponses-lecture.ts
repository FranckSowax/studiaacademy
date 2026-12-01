import type { createAdminClient } from '@/lib/supabase/admin'
import type { Fiche } from './fiche'
import type { ContenuReponse } from './reponse'

/**
 * Lecture des réponses d'un diagnostic, pour la synthèse et les exports.
 * Serveur uniquement, avec la clé de service : à n'appeler que derrière un contrôle d'accès.
 */

type Admin = ReturnType<typeof createAdminClient>

const TABLE = 'company_diagnostic_responses'
// WHY: la colonne `cid` (identifiant de navigateur) n'est jamais lue : elle ne sert qu'aux doublons.
const COLONNES = 'id, departement_id, departement_libre, contenu, total_heures, incoherente, envois, recue_le'
export const TAILLE_PAGE = 1000
export const PLAFOND_REPONSES = 5000

export interface LigneReponse {
  id: string
  departement_id: string
  departement_libre: string | null
  contenu: ContenuReponse
  total_heures: number
  incoherente: boolean
  envois: number
  recue_le: string
}

/**
 * Nom du département d'une réponse : celui de la fiche, sinon « Autre : » suivi des mots saisis
 * par l'employé. WHY: texte libre — réservé à l'équipe Studia, jamais à la vue de la direction.
 *
 * @example
 * libelleDepartement(reponse, diagnostic.fiche) // 'Maintenance' ou 'Autre : Sécurité du site'
 */
export function libelleDepartement(r: LigneReponse, fiche: Pick<Fiche, 'departements'>): string {
  const connu = fiche.departements.find((d) => d.id === r.departement_id)
  if (connu) return connu.label
  const libre = r.contenu.deptLibre || r.departement_libre
  return libre ? `Autre : ${libre}` : 'Autre'
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

const LISTES_TACHE = ['source', 'pain', 'wish', 'audience'] as const
const LISTES_REPONSE = ['interests', 'formatPref', 'brakes'] as const

const tacheLisible = (t: unknown): boolean =>
  estObjet(t) &&
  typeof t.id === 'string' &&
  typeof t.label === 'string' &&
  estNombre(t.hours) &&
  estNombre(t.potential) &&
  LISTES_TACHE.every((c) => Array.isArray(t[c]))

/**
 * Le JSON lu en base a-t-il la forme d'une réponse enregistrée par la collecte ?
 * WHY: la colonne est du JSON libre. Tout ce que la synthèse et les exports parcourent est
 * vérifié ici, une fois, pour qu'une ligne abîmée soit ignorée au lieu de lever une exception.
 *
 * @example
 * if (contenuLisible(ligne.contenu)) reponses.push(ligne)
 */
export function contenuLisible(v: unknown): v is ContenuReponse {
  return (
    estObjet(v) &&
    typeof v.fonction === 'string' &&
    estNombre(v.level) &&
    typeof v.question === 'string' &&
    Array.isArray(v.tasks) &&
    v.tasks.every(tacheLisible) &&
    LISTES_REPONSE.every((c) => Array.isArray(v[c]))
  )
}

const ligneLisible = (l: unknown): l is LigneReponse =>
  estObjet(l) && typeof l.id === 'string' && typeof l.departement_id === 'string' && contenuLisible(l.contenu)

async function lirePage(admin: Admin, diagnosticId: string, debut: number, fin: number): Promise<unknown[] | null> {
  const { data, error } = await admin
    .from(TABLE)
    .select(COLONNES)
    .eq('diagnostic_id', diagnosticId)
    .order('recue_le')
    // WHY: deux réponses reçues au même instant doivent garder le même rang d'une page à l'autre.
    .order('id')
    .range(debut, fin)
  if (error) {
    console.error(`[diagnostic-ia] lecture des réponses impossible (${error.code})`)
    return null
  }
  return data ?? []
}

/**
 * Toutes les réponses d'un diagnostic, les plus anciennes d'abord, lues par pages de 1 000.
 * `erreur` : une lecture a échoué, la liste s'arrête là où elle en était. `tronque` : il existe
 * plus de 5 000 réponses, seules les 5 000 premières sont rendues.
 *
 * @example
 * const { reponses, erreur, tronque } = await lireReponses(createAdminClient(), diagnostic.id)
 * if (!erreur) afficher(synthesePourStudia(reponses, diagnostic.fiche, catalogue))
 */
export async function lireReponses(
  admin: Admin,
  diagnosticId: string,
): Promise<{ reponses: LigneReponse[]; erreur: boolean; tronque: boolean }> {
  const reponses: LigneReponse[] = []
  for (let debut = 0; debut < PLAFOND_REPONSES; debut += TAILLE_PAGE) {
    const page = await lirePage(admin, diagnosticId, debut, debut + TAILLE_PAGE - 1)
    if (!page) return { reponses, erreur: true, tronque: false }
    reponses.push(...page.filter(ligneLisible))
    if (page.length < TAILLE_PAGE) return { reponses, erreur: false, tronque: false }
  }
  // Plafond atteint : une seule ligne de plus suffit à savoir s'il en reste.
  const suite = await lirePage(admin, diagnosticId, PLAFOND_REPONSES, PLAFOND_REPONSES)
  return { reponses, erreur: suite === null, tronque: (suite ?? []).length > 0 }
}
