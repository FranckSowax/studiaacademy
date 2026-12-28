'use server'

import { revalidatePath } from 'next/cache'
import { consumeRateLimit, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { estUuid } from './dossier-regles'
import { prevenirResponsable } from './responsable-alerte'
import { lireEspaceDuCompte } from './ressources-acces'
import { lireApercusSuivi, lireContexteSuivi, lireTaches, type ApercuSuivi } from './suivi-acces'
import { echeanceCourante, etatEcheances, lirePointInput, lireTacheInput, TACHES_MAX, type TacheSuivie } from './suivi-regles'

/**
 * Actions du participant sur SON suivi, depuis son compte. Chaque action
 * vérifie la connexion, puis que le compte a suivi la formation de l'espace ;
 * elle n'écrit que sur les tâches de ce compte.
 */

type Echec = { ok: false; error: string }
type Admin = ReturnType<typeof createAdminClient>
const NON_CONNECTE: Echec = { ok: false, error: 'Votre session a expiré. Reconnectez-vous.' }
const INTROUVABLE: Echec = { ok: false, error: 'Cette formation n’est pas rattachée à votre compte.' }
const ECHEC: Echec = { ok: false, error: 'Enregistrement impossible. Réessayez dans un instant.' }
/** Un seul e-mail d'alerte par personne et par jour. */
const ALERTES: RateLimitRule = { limit: 1, windowSeconds: 86_400 }

interface Acces {
  ok: true
  admin: Admin
  compte: { id: string; email: string | null; prenom: string | null }
  taches: TacheSuivie[]
}

async function ouvrir(espaceId: string): Promise<Acces | Echec> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return NON_CONNECTE
  const admin = createAdminClient()
  if (!(await lireEspaceDuCompte(admin, espaceId, data.user.id))) return INTROUVABLE
  const lu = await lireTaches(admin, espaceId, data.user.id)
  if (!lu.ok) {
    console.error(`[suivi] lecture impossible (${lu.code})`)
    return ECHEC
  }
  const nom = data.user.user_metadata?.full_name
  return {
    ok: true,
    admin,
    compte: { id: data.user.id, email: data.user.email ?? null, prenom: typeof nom === 'string' ? nom.trim().split(/\s+/)[0] || null : null },
    taches: lu.taches,
  }
}

const revalider = (espaceId: string) => revalidatePath(`/dashboard/suivi/${espaceId}`)

/** Suivis du compte connecté, pour la carte du tableau de bord. */
export async function lireMesSuivis(): Promise<ApercuSuivi[]> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return []
  return lireApercusSuivi(createAdminClient(), { id: data.user.id, email: data.user.email ?? null }, Date.now())
}

export async function ajouterTache(espaceId: string, saisie: unknown): Promise<{ ok: true } | Echec> {
  const lu = lireTacheInput(saisie)
  if (!lu.ok) return lu
  const acces = await ouvrir(espaceId)
  if (!acces.ok) return acces
  const pris = new Set(acces.taches.map((t) => t.rang))
  const rang = Array.from({ length: TACHES_MAX }, (_, i) => i + 1).find((r) => !pris.has(r))
  if (!rang) return { ok: false, error: `${TACHES_MAX} tâches au plus. Retirez-en une pour la remplacer.` }
  const { error } = await acces.admin
    .from('formation_suivi_taches')
    .insert({ espace_id: espaceId, user_id: acces.compte.id, rang, ...lu.valeurs })
  if (error) {
    // 23505 : la même place vient d'être prise dans un autre onglet.
    if (error.code === '23505') return { ok: false, error: 'Vos tâches ont changé. Rechargez la page.' }
    console.error(`[suivi] tâche non créée (${error.code})`)
    return ECHEC
  }
  revalider(espaceId)
  return { ok: true }
}

export async function retirerTache(espaceId: string, tacheId: string): Promise<{ ok: true } | Echec> {
  if (!estUuid(tacheId)) return INTROUVABLE
  const acces = await ouvrir(espaceId)
  if (!acces.ok) return acces
  const { error } = await acces.admin
    .from('formation_suivi_taches')
    .delete()
    .eq('id', tacheId)
    .eq('espace_id', espaceId)
    .eq('user_id', acces.compte.id)
  if (error) return ECHEC
  revalider(espaceId)
  return { ok: true }
}

/** Enregistre (ou modifie) le point de l'échéance en cours pour une tâche. */
export async function enregistrerPoint(espaceId: string, tacheId: string, saisie: unknown): Promise<{ ok: true } | Echec> {
  const lu = lirePointInput(saisie)
  if (!lu.ok) return lu
  const acces = await ouvrir(espaceId)
  if (!acces.ok) return acces
  const tache = acces.taches.find((t) => t.id === tacheId)
  if (!tache) return { ok: false, error: 'Tâche introuvable. Rechargez la page.' }
  const contexte = await lireContexteSuivi(acces.admin, espaceId, acces.compte)
  if (!contexte) return INTROUVABLE
  // L'échéance est décidée ici, jamais par le navigateur.
  const echeance = echeanceCourante(etatEcheances(contexte.formation.date, Date.now()))
  if (!echeance) return { ok: false, error: 'Votre premier point n’est pas encore ouvert.' }

  const { error } = await acces.admin
    .from('formation_suivi_points')
    .upsert(
      { tache_id: tacheId, echeance_jours: echeance.jours, ...lu.valeurs, updated_at: new Date().toISOString() },
      { onConflict: 'tache_id,echeance_jours' },
    )
  if (error) {
    console.error(`[suivi] point non enregistré (${error.code})`)
    return ECHEC
  }

  const { blocage } = lu.valeurs
  const dejaSignale = tache.points.some((p) => p.echeance_jours === echeance.jours && p.blocage)
  if (blocage && !dejaSignale && (await consumeRateLimit(`suivi-aide:${acces.compte.id}`, ALERTES))) {
    await prevenirResponsable(acces.admin, espaceId, { prenom: acces.compte.prenom, tache: tache.intitule, blocage })
  }
  revalider(espaceId)
  return { ok: true }
}
