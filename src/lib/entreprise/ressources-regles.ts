/**
 * Règles pures des espaces de ressources : lecture des saisies de l'admin,
 * contrôle des fichiers, regroupement pour l'affichage. Aucun accès réseau.
 */

export const GROUPES = ['fiche', 'conseils', 'demandes', 'exercices', 'documents'] as const
export type GroupeRessource = (typeof GROUPES)[number]

export const LIBELLE_GROUPE: Record<GroupeRessource, string> = {
  fiche: 'La fiche à garder',
  conseils: 'Conseils et astuces',
  demandes: 'Demandes prêtes à l’emploi',
  exercices: 'Exercices',
  documents: 'Documents d’exercice',
}

export const FICHIER_MAX_OCTETS = 10 * 1024 * 1024
export const DEMANDES_MAX = 30
const EXTENSIONS = new Set(['pdf', 'txt', 'csv', 'xlsx', 'docx'])

export interface Ressource {
  id: string
  espace_id: string
  groupe: GroupeRessource
  titre: string
  texte: string | null
  demandes: string[]
  fichier_chemin: string | null
  fichier_nom: string | null
  ordre: number
}

export interface Espace {
  id: string
  company_session_id: string
  titre: string
  introduction: string | null
  publie: boolean
  /** Un lien de partage existe (le jeton lui-même n'est jamais relu). */
  partage_actif: boolean
}

type Echec = { ok: false; error: string }
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const champs = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export const estGroupe = (v: unknown): v is GroupeRessource => GROUPES.includes(v as GroupeRessource)

/** Une demande par ligne non vide, 30 au plus, 1 000 caractères chacune. */
export function lireDemandes(saisie: unknown): string[] {
  if (typeof saisie !== 'string') return []
  return saisie
    .split(/\r?\n/)
    .map((l) => l.trim().slice(0, 1000))
    .filter(Boolean)
    .slice(0, DEMANDES_MAX)
}

export function lireEspaceInput(saisie: unknown): { ok: true; valeurs: { titre: string; introduction: string | null } } | Echec {
  const s = champs(saisie)
  const titre = texte(s.titre, 160)
  if (titre.length < 3) return { ok: false, error: 'Donnez un titre d’au moins 3 caractères.' }
  return { ok: true, valeurs: { titre, introduction: texte(s.introduction, 600) || null } }
}

export interface RessourceValeurs {
  groupe: GroupeRessource
  titre: string
  texte: string | null
  demandes: string[]
}

export function lireRessourceInput(saisie: unknown): { ok: true; valeurs: RessourceValeurs } | Echec {
  const s = champs(saisie)
  if (!estGroupe(s.groupe)) return { ok: false, error: 'Rubrique inconnue.' }
  const titre = texte(s.titre, 160)
  if (!titre) return { ok: false, error: 'Donnez un titre à la ressource.' }
  return { ok: true, valeurs: { groupe: s.groupe, titre, texte: texte(s.texte, 2000) || null, demandes: lireDemandes(s.demandes) } }
}

/** Contrôle la taille et l'extension d'un fichier envoyé par l'admin. */
export function validerFichier(fichier: { name: string; size: number }): { ok: true; extension: string } | Echec {
  const extension = fichier.name.split('.').pop()?.toLowerCase() ?? ''
  if (!EXTENSIONS.has(extension)) return { ok: false, error: 'Type de fichier refusé. Acceptés : pdf, txt, csv, xlsx, docx.' }
  if (fichier.size <= 0) return { ok: false, error: 'Ce fichier est vide.' }
  if (fichier.size > FICHIER_MAX_OCTETS) return { ok: false, error: 'Fichier trop lourd : 10 Mo au plus.' }
  return { ok: true, extension }
}

/** Chemin dans le bucket : jamais le nom d'origine, pour éviter tout caractère piégé. */
export const cheminFichier = (espaceId: string, ressourceId: string, extension: string) => `${espaceId}/${ressourceId}.${extension}`

/**
 * Ordre d'affichage : `ordre`, puis l'identifiant pour départager deux
 * ressources de même ordre. Le serveur et l'écran trient ainsi tous les deux,
 * donc la voisine échangée par « monter / descendre » est celle qu'on voit.
 */
export const comparerRessources = (a: Pick<Ressource, 'ordre' | 'id'>, b: Pick<Ressource, 'ordre' | 'id'>) =>
  a.ordre - b.ordre || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Ressources par rubrique, dans l'ordre d'affichage ; les rubriques vides sont omises. */
export function grouperRessources(ressources: Ressource[]): { groupe: GroupeRessource; libelle: string; ressources: Ressource[] }[] {
  return GROUPES.map((groupe) => ({
    groupe,
    libelle: LIBELLE_GROUPE[groupe],
    ressources: ressources.filter((r) => r.groupe === groupe).sort(comparerRessources),
  })).filter((g) => g.ressources.length > 0)
}
