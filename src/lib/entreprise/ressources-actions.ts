'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { estUuid } from './dossier-regles'
import { BUCKET_RESSOURCES, espaceDeLEntreprise, lireRessources, MIGRATION_RESSOURCES } from './ressources-acces'
import { lireEspaceInput } from './ressources-regles'

/**
 * Actions de l'admin sur les espaces de ressources d'un dossier entreprise.
 * Chaque action commence par requireAdmin(), puis vérifie que l'espace
 * appartient bien à une session de l'entreprise désignée.
 * L'envoi de fichiers passe par la route /api/admin/entreprise/[id]/ressources.
 */

type Echec = { ok: false; error: string }
const INTROUVABLE: Echec = { ok: false, error: 'Espace introuvable pour cette entreprise.' }
const ABSENT = new Set(['42P01', '42703', 'PGRST204', 'PGRST205'])
const echecBase = (code: string | undefined): Echec => ({
  ok: false,
  error: code && ABSENT.has(code) ? MIGRATION_RESSOURCES : 'Enregistrement impossible. Réessayez dans un instant.',
})
const revalider = (entrepriseId: string) => revalidatePath(`/admin/entreprise/${entrepriseId}`)

/** Crée l'espace (non publié) d'une session rattachée à l'entreprise. */
export async function creerEspace(entrepriseId: string, lienId: string, saisie: unknown): Promise<{ ok: true; id: string } | Echec> {
  await requireAdmin()
  if (!estUuid(entrepriseId) || !estUuid(lienId)) return INTROUVABLE
  const lu = lireEspaceInput(saisie)
  if (!lu.ok) return lu
  const admin = createAdminClient()
  const lien = await admin.from('company_sessions').select('id').eq('id', lienId).eq('company_id', entrepriseId).maybeSingle()
  if (!lien.data) return { ok: false, error: 'Cette session n’est pas rattachée à l’entreprise.' }
  const { data, error } = await admin.from('formation_espaces').insert({ company_session_id: lienId, ...lu.valeurs }).select('id').single()
  if (error || !data) {
    console.error(`[ressources] création impossible (${error?.code})`)
    return error?.code === '23505' ? { ok: false, error: 'Cette session a déjà un espace.' } : echecBase(error?.code)
  }
  revalider(entrepriseId)
  return { ok: true, id: (data as { id: string }).id }
}

export async function modifierEspace(entrepriseId: string, espaceId: string, saisie: unknown): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const lu = lireEspaceInput(saisie)
  if (!lu.ok) return lu
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const { error } = await admin.from('formation_espaces').update(lu.valeurs).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true }
}

/** Publie ou dépublie : un espace dépublié n'est plus lisible par aucun lien. */
export async function publierEspace(entrepriseId: string, espaceId: string, publie: boolean): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const { error } = await admin.from('formation_espaces').update({ publie: publie === true }).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true }
}

/**
 * Génère un nouveau lien de partage et invalide le précédent. Le jeton en
 * clair n'est renvoyé qu'ici : seule son empreinte est conservée.
 */
export async function genererLienPartage(entrepriseId: string, espaceId: string): Promise<{ ok: true; jeton: string } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const jeton = genererJeton()
  const { error } = await admin.from('formation_espaces').update({ partage_empreinte: empreinteJeton(jeton) }).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true, jeton }
}

export async function revoquerLienPartage(entrepriseId: string, espaceId: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const { error } = await admin.from('formation_espaces').update({ partage_empreinte: null }).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true }
}

/** Supprime une ressource et son fichier. */
export async function supprimerRessource(entrepriseId: string, espaceId: string, ressourceId: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!estUuid(ressourceId) || !(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const cible = (await lireRessources(admin, [espaceId])).find((r) => r.id === ressourceId)
  if (!cible) return { ok: false, error: 'Cette ressource n’existe plus.' }
  const { error } = await admin.from('formation_ressources').delete().eq('id', ressourceId).eq('espace_id', espaceId)
  if (error) return echecBase(error.code)
  if (cible.fichier_chemin) await admin.storage.from(BUCKET_RESSOURCES).remove([cible.fichier_chemin])
  revalider(entrepriseId)
  return { ok: true }
}

/** Monte ou descend une ressource dans sa rubrique, en échangeant son ordre avec sa voisine. */
export async function deplacerRessource(
  entrepriseId: string,
  espaceId: string,
  ressourceId: string,
  sens: 'haut' | 'bas',
): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!estUuid(ressourceId) || !(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const toutes = await lireRessources(admin, [espaceId])
  const cible = toutes.find((r) => r.id === ressourceId)
  if (!cible) return { ok: false, error: 'Cette ressource n’existe plus.' }
  const rubrique = toutes.filter((r) => r.groupe === cible.groupe)
  const voisine = rubrique[rubrique.indexOf(cible) + (sens === 'haut' ? -1 : 1)]
  if (!voisine) return { ok: true }
  // Deux ressources de même ordre (anciennes données) : la voisine prend la place d'à côté.
  const ordreVoisine = voisine.ordre === cible.ordre ? cible.ordre + (sens === 'haut' ? 1 : -1) : cible.ordre
  const a = await admin.from('formation_ressources').update({ ordre: voisine.ordre }).eq('id', cible.id)
  const b = await admin.from('formation_ressources').update({ ordre: ordreVoisine }).eq('id', voisine.id)
  if (a.error || b.error) return echecBase(a.error?.code ?? b.error?.code)
  revalider(entrepriseId)
  return { ok: true }
}
