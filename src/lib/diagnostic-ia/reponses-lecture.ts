import type { createAdminClient } from '@/lib/supabase/admin'
import type { Fiche } from './fiche'
import type { ContenuReponse } from './reponse'

/**
 * Lecture des réponses d'un diagnostic, pour la synthèse et les exports.
 * Serveur uniquement, avec la clé de service : à n'appeler que derrière un contrôle d'accès.
 */

type Admin = ReturnType<typeof createAdminClient>

const TABLE = 'company_diagnostic_responses'
// WHY: l'identifiant de navigateur ne sert qu'à repérer les doublons à la collecte. La colonne
// `cid` n'est jamais lue ; la copie que la collecte en garde dans `contenu` est retirée de chaque
// ligne dès la lecture (voir `sansCid`) : rien de ce module ne la rend.
const COLONNES = 'id, departement_id, departement_libre, contenu, total_heures, incoherente, envois, recue_le'
export const TAILLE_PAGE = 1000
export const PLAFOND_REPONSES = 5000

export interface LigneReponse {
  id: string
  departement_id: string
  departement_libre: string | null
  /** Le contenu enregistré, sans l'identifiant de navigateur. */
  contenu: Omit<ContenuReponse, 'cid'>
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

type LigneBrute = Omit<LigneReponse, 'contenu'> & { contenu: ContenuReponse }

const ligneLisible = (l: unknown): l is LigneBrute =>
  estObjet(l) && typeof l.id === 'string' && typeof l.departement_id === 'string' && contenuLisible(l.contenu)

/** La ligne sans l'identifiant de navigateur que la collecte a copié dans son contenu. */
function sansCid(l: LigneBrute): LigneReponse {
  const contenu: Partial<ContenuReponse> = { ...l.contenu }
  delete contenu.cid
  return { ...l, contenu: contenu as LigneReponse['contenu'] }
}

async function lirePage(admin: Admin, diagnosticId: string, debut: number, fin: number): Promise<unknown[] | null> {
  const { data, error } = await admin
    .from(TABLE)
    .select(COLONNES)
    .eq('diagnostic_id', diagnosticId)
    // WHY: le rang d'une ligne ne doit pas changer d'une page à l'autre. `recue_le` est réécrite
    // quand un employé renvoie sa réponse ; `id` ne change jamais. L'ordre d'arrivée est rétabli
    // en mémoire, une fois tout lu.
    .order('id')
    .range(debut, fin)
  if (error) {
    console.error(`[diagnostic-ia] lecture des réponses impossible (${error.code})`)
    return null
  }
  return data ?? []
}

const parArrivee = (a: LigneReponse, b: LigneReponse) =>
  a.recue_le < b.recue_le ? -1 : a.recue_le > b.recue_le ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0

/**
 * Toutes les réponses d'un diagnostic, les plus anciennes d'abord, sans identifiant de navigateur.
 * `erreur` : une lecture a échoué, la liste s'arrête là où elle en était. `tronque` : il existe
 * plus de 5 000 réponses, seules 5 000 sont rendues. `illisibles` : lignes écartées parce que
 * leur contenu n'a pas la forme attendue — à signaler, jamais à passer sous silence.
 * WHY: la lecture avance du nombre de lignes reçues et ne s'arrête que sur une page vide. Si le
 * serveur plafonne plus bas que la page demandée, une page courte n'est pas la dernière.
 *
 * @example
 * const { reponses, erreur, tronque, illisibles } = await lireReponses(createAdminClient(), diagnostic.id)
 * if (!erreur) afficher(synthesePourStudia(reponses, diagnostic.fiche, catalogue))
 */
export async function lireReponses(
  admin: Admin,
  diagnosticId: string,
): Promise<{ reponses: LigneReponse[]; erreur: boolean; tronque: boolean; illisibles: number }> {
  const reponses: LigneReponse[] = []
  let illisibles = 0
  let lues = 0
  const rendre = (erreur: boolean, tronque: boolean) => ({ reponses: reponses.sort(parArrivee), erreur, tronque, illisibles })
  while (lues < PLAFOND_REPONSES) {
    const page = await lirePage(admin, diagnosticId, lues, Math.min(lues + TAILLE_PAGE, PLAFOND_REPONSES) - 1)
    if (!page) return rendre(true, false)
    if (page.length === 0) return rendre(false, false)
    const lisibles = page.filter(ligneLisible)
    reponses.push(...lisibles.map(sansCid))
    illisibles += page.length - lisibles.length
    lues += page.length
  }
  // Plafond atteint : une seule ligne de plus suffit à savoir s'il en reste.
  const suite = await lirePage(admin, diagnosticId, PLAFOND_REPONSES, PLAFOND_REPONSES)
  return rendre(suite === null, (suite ?? []).length > 0)
}
