import type { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton } from './bilan-jeton'
import { estUuid } from './dossier-regles'
import { comparerRessources, estGroupe, type Espace, type Ressource } from './ressources-regles'

/**
 * Lectures des espaces de ressources. Serveur uniquement, avec la clé de
 * service. Les fonctions appelées par les pages des participants ne
 * renvoient jamais qu'un espace PUBLIÉ, désigné par un jeton valide ou par
 * une participation du compte à la session.
 */

type Admin = ReturnType<typeof createAdminClient>
type Ligne = Record<string, unknown>

export const BUCKET_RESSOURCES = 'formation-ressources'
export const MIGRATION_RESSOURCES = 'Appliquez la migration 20261225120000_formation_espaces.sql pour gérer les ressources.'
const URL_SIGNEE_SECONDES = 300

const COLONNES_ESPACE = 'id, company_session_id, titre, introduction, publie, partage_empreinte'
const COLONNES_RESSOURCE = 'id, espace_id, groupe, titre, texte, demandes, fichier_chemin, fichier_nom, ordre'

const chaine = (v: unknown) => (typeof v === 'string' ? v : null)

function versEspace(l: Ligne): Espace {
  return {
    id: String(l.id),
    company_session_id: String(l.company_session_id),
    titre: String(l.titre ?? ''),
    introduction: chaine(l.introduction),
    publie: l.publie === true,
    partage_actif: typeof l.partage_empreinte === 'string' && l.partage_empreinte.length > 0,
  }
}

function versRessource(l: Ligne): Ressource | null {
  if (!estGroupe(l.groupe)) return null
  return {
    id: String(l.id),
    espace_id: String(l.espace_id),
    groupe: l.groupe,
    titre: String(l.titre ?? ''),
    texte: chaine(l.texte),
    demandes: Array.isArray(l.demandes) ? l.demandes.filter((d): d is string => typeof d === 'string') : [],
    fichier_chemin: chaine(l.fichier_chemin),
    fichier_nom: chaine(l.fichier_nom),
    ordre: typeof l.ordre === 'number' ? l.ordre : 0,
  }
}

/** Ressources d'un ou plusieurs espaces, triées par ordre puis par identifiant. */
export async function lireRessources(admin: Admin, espaceIds: string[]): Promise<Ressource[]> {
  if (espaceIds.length === 0) return []
  const { data } = await admin.from('formation_ressources').select(COLONNES_RESSOURCE).in('espace_id', espaceIds).limit(2000)
  return ((data ?? []) as Ligne[])
    .map(versRessource)
    .filter((r): r is Ressource => r !== null)
    .sort(comparerRessources)
}

export interface EspaceAdmin extends Espace {
  ressources: Ressource[]
}

/** Espaces des sessions d'une entreprise, pour la section admin. */
export async function lireEspacesEntreprise(admin: Admin, companyId: string): Promise<{ espaces: EspaceAdmin[]; erreur: string | null }> {
  const liens = await admin.from('company_sessions').select('id').eq('company_id', companyId)
  const ids = ((liens.data ?? []) as { id: string }[]).map((l) => l.id)
  if (ids.length === 0) return { espaces: [], erreur: null }
  const espaces = await admin.from('formation_espaces').select(COLONNES_ESPACE).in('company_session_id', ids)
  if (espaces.error) {
    console.error(`[ressources] espaces illisibles (${espaces.error.code})`)
    return { espaces: [], erreur: MIGRATION_RESSOURCES }
  }
  const liste = ((espaces.data ?? []) as Ligne[]).map(versEspace)
  const ressources = await lireRessources(admin, liste.map((e) => e.id))
  return { erreur: null, espaces: liste.map((e) => ({ ...e, ressources: ressources.filter((r) => r.espace_id === e.id) })) }
}

/** L'espace, s'il appartient bien à une session de cette entreprise ; sinon null. */
export async function espaceDeLEntreprise(admin: Admin, entrepriseId: string, espaceId: string): Promise<Espace | null> {
  if (!estUuid(entrepriseId) || !estUuid(espaceId)) return null
  const espace = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('id', espaceId).maybeSingle()
  if (!espace.data) return null
  const e = versEspace(espace.data as Ligne)
  const lien = await admin.from('company_sessions').select('id').eq('id', e.company_session_id).eq('company_id', entrepriseId).maybeSingle()
  return lien.data ? e : null
}

/**
 * RÉSERVÉ À L'ADMIN (aperçu) : l'espace et ses ressources, PUBLIÉ OU NON.
 * Ne jamais appeler depuis une page de participant ; l'appelant a déjà passé
 * requireAdmin(). L'appartenance à l'entreprise est vérifiée ici.
 */
export async function lireEspaceAdmin(admin: Admin, entrepriseId: string, espaceId: string): Promise<(EspacePublic & { publie: boolean }) | null> {
  const e = await espaceDeLEntreprise(admin, entrepriseId, espaceId)
  if (!e) return null
  return { id: e.id, titre: e.titre, introduction: e.introduction, publie: e.publie, ressources: await lireRessources(admin, [e.id]) }
}

/** Ce que voit un participant : jamais le lien de partage ni l'entreprise. */
export interface EspacePublic {
  id: string
  titre: string
  introduction: string | null
  ressources: Ressource[]
}

async function publier(admin: Admin, ligne: Ligne | null): Promise<EspacePublic | null> {
  if (!ligne || ligne.publie !== true) return null
  const e = versEspace(ligne)
  return { id: e.id, titre: e.titre, introduction: e.introduction, ressources: await lireRessources(admin, [e.id]) }
}

/** Espace publié désigné par son jeton de partage, ou null. */
export async function lireEspacePartage(admin: Admin, jeton: unknown): Promise<EspacePublic | null> {
  const empreinte = empreinteJeton(jeton)
  if (!empreinte) return null
  const { data } = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('partage_empreinte', empreinte).eq('publie', true).maybeSingle()
  return publier(admin, data as Ligne | null)
}

/** Espace publié désigné par son identifiant (l'appelant a déjà vérifié le droit d'accès), ou null. */
export async function lireEspacePublie(admin: Admin, espaceId: string): Promise<EspacePublic | null> {
  if (!estUuid(espaceId)) return null
  const { data } = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('id', espaceId).eq('publie', true).maybeSingle()
  return publier(admin, data as Ligne | null)
}

/** Code Studia Live de la session d'un espace, ou null (événement en présentiel). */
async function codeDeLEspace(admin: Admin, companySessionId: string): Promise<string | null> {
  const lien = await admin.from('company_sessions').select('live_session_id').eq('id', companySessionId).maybeSingle()
  const liveId = (lien.data as { live_session_id: string | null } | null)?.live_session_id
  if (!liveId) return null
  const session = await admin.from('live_sessions_suivi').select('code').eq('live_session_id', liveId).maybeSingle()
  return (session.data as { code: string } | null)?.code ?? null
}

/** Espace publié, ouvert à un compte qui a participé à la session ; sinon null. */
export async function lireEspaceDuCompte(admin: Admin, espaceId: string, userId: string): Promise<EspacePublic | null> {
  if (!estUuid(espaceId) || !estUuid(userId)) return null
  const { data } = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('id', espaceId).eq('publie', true).maybeSingle()
  if (!data) return null
  const code = await codeDeLEspace(admin, String((data as Ligne).company_session_id))
  if (!code) return null
  const participation = await admin.from('live_participations').select('id').eq('user_id', userId).eq('session_code', code).limit(1)
  if (((participation.data ?? []) as Ligne[]).length === 0) return null
  return publier(admin, data as Ligne)
}

/** Pour le tableau de bord : identifiant de l'espace publié de chaque session suivie, par code de session. */
export async function lireEspacesDuCompte(admin: Admin, userId: string): Promise<Record<string, string>> {
  const participations = await admin.from('live_participations').select('session_code').eq('user_id', userId)
  const codes = [...new Set(((participations.data ?? []) as { session_code: string }[]).map((p) => p.session_code))]
  if (codes.length === 0) return {}
  const sessions = await admin.from('live_sessions_suivi').select('live_session_id, code').in('code', codes)
  const codeParLive = new Map(((sessions.data ?? []) as { live_session_id: string; code: string }[]).map((s) => [s.live_session_id, s.code]))
  if (codeParLive.size === 0) return {}
  const liens = await admin.from('company_sessions').select('id, live_session_id').in('live_session_id', [...codeParLive.keys()])
  const codeParLien = new Map(
    ((liens.data ?? []) as { id: string; live_session_id: string }[]).map((l) => [l.id, codeParLive.get(l.live_session_id) ?? '']),
  )
  if (codeParLien.size === 0) return {}
  const espaces = await admin.from('formation_espaces').select('id, company_session_id').in('company_session_id', [...codeParLien.keys()]).eq('publie', true)
  const parCode: Record<string, string> = {}
  for (const e of (espaces.data ?? []) as { id: string; company_session_id: string }[]) {
    const code = codeParLien.get(e.company_session_id)
    if (code) parCode[code] = e.id
  }
  return parCode
}

/** URL signée (5 minutes) du fichier d'une ressource de CET espace, ou null. */
export async function urlFichier(admin: Admin, espaceId: string, ressourceId: string): Promise<string | null> {
  if (!estUuid(espaceId) || !estUuid(ressourceId)) return null
  const { data } = await admin.from('formation_ressources').select('fichier_chemin, fichier_nom').eq('id', ressourceId).eq('espace_id', espaceId).maybeSingle()
  const r = data as { fichier_chemin: string | null; fichier_nom: string | null } | null
  if (!r?.fichier_chemin) return null
  // storage-js colle l'option `download` dans l'URL sans l'échapper : « R&D #2.xlsx » serait
  // coupé au premier & ou #. On signe donc sans elle, puis on pose le paramètre nous-mêmes.
  const signe = await admin.storage.from(BUCKET_RESSOURCES).createSignedUrl(r.fichier_chemin, URL_SIGNEE_SECONDES)
  if (!signe.data?.signedUrl) return null
  const url = new URL(signe.data.signedUrl)
  url.searchParams.set('download', r.fichier_nom ?? '')
  return url.toString()
}

/** Retire des fichiers du stockage. Un échec est journalisé (sans chemin) : il laisse des fichiers orphelins, pas de lien mort. */
export async function retirerFichiers(admin: Admin, chemins: string[]): Promise<void> {
  if (chemins.length === 0) return
  const { error } = await admin.storage.from(BUCKET_RESSOURCES).remove(chemins)
  if (error) console.error(`[ressources] ${chemins.length} fichier(s) non retiré(s) du stockage`)
}

/**
 * Chemins des fichiers de l'espace d'une session rattachée. À relever AVANT de
 * supprimer le rattachement (la cascade efface les lignes, pas les fichiers),
 * puis à passer à retirerFichiers() une fois la suppression réussie.
 */
export async function cheminsFichiersDeLaSession(admin: Admin, companySessionId: string): Promise<string[]> {
  const espace = await admin.from('formation_espaces').select('id').eq('company_session_id', companySessionId).maybeSingle()
  const id = (espace.data as { id: string } | null)?.id
  if (!id) return []
  return (await lireRessources(admin, [id])).map((r) => r.fichier_chemin).filter((c): c is string => !!c)
}

export interface FichiersDuPresentiel {
  /** Rattachement de la session à une entreprise, s'il y en a un. */
  lienId: string | null
  chemins: string[]
}

/** Fichiers de l'espace d'une session présentielle, à relever AVANT de supprimer la session. */
export async function releverFichiersDuPresentiel(admin: Admin, presentielSessionId: string): Promise<FichiersDuPresentiel> {
  if (!estUuid(presentielSessionId)) return { lienId: null, chemins: [] }
  const lien = await admin.from('company_sessions').select('id').eq('presentiel_session_id', presentielSessionId).maybeSingle()
  const lienId = (lien.data as { id: string } | null)?.id ?? null
  return { lienId, chemins: lienId ? await cheminsFichiersDeLaSession(admin, lienId) : [] }
}

/**
 * Après la suppression d'une session présentielle : retire les fichiers relevés,
 * mais seulement si le rattachement a bien disparu (une suppression sans effet
 * — session introuvable, droits — ne doit pas laisser un espace aux liens morts).
 */
export async function retirerFichiersDuPresentielSupprime(admin: Admin, releve: FichiersDuPresentiel): Promise<void> {
  if (!releve.lienId || releve.chemins.length === 0) return
  const lien = await admin.from('company_sessions').select('id').eq('id', releve.lienId).maybeSingle()
  if (lien.error || lien.data) return
  await retirerFichiers(admin, releve.chemins)
}
