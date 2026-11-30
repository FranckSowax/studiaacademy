'use server'

import { createClient } from '@/lib/supabase/server'
import { consumeRateLimit, currentClientIp } from '@/lib/security/rate-limit'
import { activerCadeauEvenement, activerCadeauFormation, type ResultatActivation } from './activation'

// 20 tentatives par heure et par adresse IP, pour les deux types de cadeau.
const REGLE_ACTIVATION = { limit: 20, windowSeconds: 3600 }
const TROP_DE_TENTATIVES = 'Trop de tentatives. Réessayez dans une heure.'

async function limiteAtteinte(): Promise<boolean> {
  const ip = await currentClientIp()
  return !(await consumeRateLimit(`cadeau:activation:ip:${ip}`, REGLE_ACTIVATION))
}

/**
 * Active un cadeau « formation en ligne » pour le compte connecté.
 * Rien ne vient du navigateur que le jeton : le compte est lu sur la session.
 *
 * @example
 * const r = await activerMonCadeau(jeton)
 * if (r.ok) router.push(r.suite)
 */
export async function activerMonCadeau(jeton: string): Promise<ResultatActivation> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Connectez-vous pour activer votre cadeau.' }
  if (await limiteAtteinte()) return { ok: false, error: TROP_DE_TENTATIVES }
  return activerCadeauFormation(String(jeton), user.id)
}

/**
 * Active un cadeau « événement » : réservation confirmée, sans compte.
 * La saisie est nettoyée côté serveur (`activerCadeauEvenement`).
 *
 * @example
 * const r = await activerMaPlace(jeton, { prenom: 'Awa', nom: 'Ndong', phone: '077123456' })
 */
export async function activerMaPlace(
  jeton: string,
  saisie: { prenom: string; nom: string; phone: string },
): Promise<ResultatActivation> {
  if (await limiteAtteinte()) return { ok: false, error: TROP_DE_TENTATIVES }
  return activerCadeauEvenement(String(jeton), saisie)
}
