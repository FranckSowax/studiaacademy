'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { lireBilanPublic } from './bilan-acces'
import { estDecisionClient, type DecisionClient, type ResultatsSondage } from './sondage'
import { lireResultatsSondage, lireSondagePublic, ouvrirSondage } from './sondage-acces'

/**
 * Actions ouvertes sans compte, depuis la page du bilan et la page d'un
 * sondage. Il n'y a PAS de requireAdmin() ici, et c'est voulu :
 *
 *  - la direction agit avec le jeton secret de son bilan. Il ne permet
 *    que de retenir, écarter ou sonder les formations de CE bilan ;
 *  - un salarié agit avec le jeton du sondage. Il ne permet que de voter.
 *
 * Chaque action revalide son jeton côté serveur, ne fait confiance à
 * aucun identifiant venu du navigateur (la formation est désignée par sa
 * position dans le bilan), et passe par un limiteur d'appels.
 */

type Echec = { ok: false; error: string }
const LIEN_INVALIDE: Echec = { ok: false, error: 'Ce lien n’est plus valable.' }
const TROP: Echec = { ok: false, error: 'Trop de demandes en peu de temps. Réessayez dans quelques minutes.' }

const DECISIONS_PAR_IP: RateLimitRule = { limit: 40, windowSeconds: 3600 }
// Les salariés d'une même entreprise partagent souvent une adresse IP : la limite
// par adresse est large, et un plafond par sondage borne le total.
const VOTES_PAR_IP: RateLimitRule = { limit: 80, windowSeconds: 3600 }
const VOTES_PAR_SONDAGE: RateLimitRule = { limit: 600, windowSeconds: 3600 }
const COOKIE_VOTE_JOURS = 180

/** La formation désignée par sa position dans le bilan du jeton, ou null. */
async function formationDuBilan(jeton: unknown, index: unknown) {
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index > 50) return null
  const admin = createAdminClient()
  const lu = await lireBilanPublic(admin, jeton)
  const formation = lu?.bilan.formations[index]
  if (!lu || !formation?.proposition_id) return null
  // La proposition doit toujours appartenir à l'entreprise du bilan.
  const { data } = await admin
    .from('company_proposals')
    .select('id, titre')
    .eq('id', formation.proposition_id)
    .eq('company_id', lu.company_id)
    .maybeSingle()
  if (!data) return null
  return { admin, companyId: lu.company_id, propositionId: formation.proposition_id, titre: formation.titre, entreprise: lu.bilan.entreprise }
}

/** Prévient l'équipe Studia d'une décision de la direction (WhatsApp, s'il est configuré). */
async function prevenirEquipe(message: string): Promise<void> {
  const telephone = process.env.STUDIA_TEAM_PHONE
  if (!telephone) return
  try {
    await sendWhatsApp(telephone, message)
  } catch {
    // La décision est enregistrée : un message non parti ne bloque rien.
  }
}

/**
 * La direction retient ou écarte une formation de son bilan ; `null`
 * retire sa décision.
 */
export async function deciderFormationClient(
  jeton: string,
  index: number,
  decision: DecisionClient | null,
): Promise<{ ok: true; decision: DecisionClient | null } | Echec> {
  if (decision !== null && !estDecisionClient(decision)) return { ok: false, error: 'Choix inconnu.' }
  if (!(await consumeRateLimit(`bilan-decision:${await currentClientIp()}`, DECISIONS_PAR_IP))) return TROP
  const cible = await formationDuBilan(jeton, index)
  if (!cible) return LIEN_INVALIDE

  const { error } = await cible.admin
    .from('company_proposals')
    .update({ decision_client: decision, decision_client_le: decision ? new Date().toISOString() : null })
    .eq('id', cible.propositionId)
    .eq('company_id', cible.companyId)
  if (error) {
    console.error(`[entreprises] décision de la direction non enregistrée (${error.code})`)
    return { ok: false, error: 'Votre choix n’a pas pu être enregistré. Réessayez dans un instant.' }
  }
  if (decision) {
    await prevenirEquipe(`${cible.entreprise} : la direction a ${decision === 'retenue' ? 'retenu' : 'écarté'} la formation « ${cible.titre} ».`)
  }
  revalidatePath(`/admin/entreprise/${cible.companyId}`)
  return { ok: true, decision }
}

/**
 * La direction ouvre le sondage d'une formation : renvoie le jeton du
 * lien à partager avec ses équipes (le même à chaque demande).
 */
export async function ouvrirSondageClient(jeton: string, index: number): Promise<{ ok: true; sondage: string } | Echec> {
  if (!(await consumeRateLimit(`bilan-decision:${await currentClientIp()}`, DECISIONS_PAR_IP))) return TROP
  const cible = await formationDuBilan(jeton, index)
  if (!cible) return LIEN_INVALIDE
  const r = await ouvrirSondage(cible.admin, cible.companyId, cible.propositionId)
  if (!r.ok) {
    console.error(`[entreprises] sondage non ouvert (${r.code})`)
    return { ok: false, error: 'Le sondage n’a pas pu être ouvert. Réessayez dans un instant.' }
  }
  revalidatePath(`/admin/entreprise/${cible.companyId}`)
  return { ok: true, sondage: r.jeton }
}

/**
 * Un salarié répond « intéressé » ou « pas intéressé ». Aucune identité
 * n'est demandée ni conservée ; un cookie évite seulement de compter deux
 * fois le même navigateur.
 */
export async function voterSondage(
  jeton: string,
  interesse: boolean,
): Promise<{ ok: true; deja: boolean; resultats: ResultatsSondage } | Echec> {
  if (typeof interesse !== 'boolean') return { ok: false, error: 'Réponse inconnue.' }
  const admin = createAdminClient()
  const sondage = await lireSondagePublic(admin, jeton)
  if (!sondage) return LIEN_INVALIDE

  const jarre = await cookies()
  const nomCookie = `sv_${sondage.id}`
  if (jarre.get(nomCookie)) return { ok: true, deja: true, resultats: sondage.resultats }

  const ip = await currentClientIp()
  if (!(await consumeRateLimit(`sondage-ip:${sondage.id}:${ip}`, VOTES_PAR_IP))) return TROP
  if (!(await consumeRateLimit(`sondage:${sondage.id}`, VOTES_PAR_SONDAGE))) return TROP

  const { error } = await admin.from('company_survey_votes').insert({ survey_id: sondage.id, interesse })
  if (error) {
    console.error(`[entreprises] vote non enregistré (${error.code})`)
    return { ok: false, error: 'Votre réponse n’a pas pu être enregistrée. Réessayez dans un instant.' }
  }
  jarre.set(nomCookie, '1', { httpOnly: true, secure: true, sameSite: 'lax', maxAge: COOKIE_VOTE_JOURS * 24 * 3600, path: '/sondage' })
  // Décompte relu après le vote : c'est lui qui s'affiche sur le lien partagé.
  return { ok: true, deja: false, resultats: await lireResultatsSondage(admin, sondage.id) }
}
