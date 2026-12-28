'use server'

import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireDestinatairePourDesinscription } from './relance-acces'

/**
 * Désinscription sans compte, par le lien personnel d'une relance. Il n'y a
 * PAS de requireAdmin() ici, et c'est voulu : le jeton secret de SA relance
 * ne permet au participant que de se désinscrire. L'action revalide le jeton
 * côté serveur et passe par un limiteur.
 */

type Echec = { ok: false; error: string }
const LIEN_INVALIDE: Echec = { ok: false, error: 'Ce lien n’est plus valable.' }
const TROP: Echec = { ok: false, error: 'Trop de demandes en peu de temps. Réessayez dans quelques minutes.' }
// Les participants d'une même entreprise partagent souvent une adresse IP.
const REPONSES_PAR_IP: RateLimitRule = { limit: 200, windowSeconds: 3600 }

/** Désinscrit l'adresse du participant de toutes les relances à venir. */
export async function seDesinscrire(jeton: string): Promise<{ ok: true } | Echec> {
  if (!(await consumeRateLimit(`relance-reponse:${await currentClientIp()}`, REPONSES_PAR_IP))) return TROP
  const admin = createAdminClient()
  // Ni limite de 60 jours ni espace publié exigés : se désinscrire reste toujours possible.
  const cible = await lireDestinatairePourDesinscription(admin, jeton)
  if (!cible) return LIEN_INVALIDE
  if (cible.desinscrit) return { ok: true }
  const { error } = await admin.from('formation_desinscriptions').insert({ email: cible.email })
  // 23505 : déjà désinscrit entre-temps, c'est le résultat voulu.
  if (error && (error as { code?: string }).code !== '23505') return { ok: false, error: 'Désinscription impossible. Réessayez dans un instant.' }
  return { ok: true }
}
