'use server'

import { sendEmail } from '@/lib/email/send'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireDestinataireParJeton } from './relance-acces'
import { lireReponseInput } from './relance-regles'

/**
 * Actions ouvertes sans compte, depuis la page de ressources ouverte par un
 * lien personnel. Il n'y a PAS de requireAdmin() ici, et c'est voulu : le
 * participant agit avec le jeton secret de SA relance, qui ne permet que
 * d'enregistrer sa propre réponse ou de se désinscrire.
 * Chaque action revalide le jeton côté serveur et passe par un limiteur.
 */

type Echec = { ok: false; error: string }
type Admin = ReturnType<typeof createAdminClient>
const LIEN_INVALIDE: Echec = { ok: false, error: 'Ce lien n’est plus valable.' }
const TROP: Echec = { ok: false, error: 'Trop de demandes en peu de temps. Réessayez dans quelques minutes.' }
// Les participants d'une même entreprise partagent souvent une adresse IP.
const REPONSES_PAR_IP: RateLimitRule = { limit: 200, windowSeconds: 3600 }

/** Prévient le responsable du dossier qu'un participant demande de l'aide. */
async function prevenirResponsable(admin: Admin, espaceId: string, prenom: string | null, blocage: string | null): Promise<void> {
  try {
    const espace = await admin.from('formation_espaces').select('titre, company_session_id').eq('id', espaceId).maybeSingle()
    const e = espace.data as { titre: string; company_session_id: string } | null
    if (!e) return
    const lien = await admin.from('company_sessions').select('company_id').eq('id', e.company_session_id).maybeSingle()
    const companyId = (lien.data as { company_id: string } | null)?.company_id
    if (!companyId) return
    const entreprise = await admin.from('company_profiles').select('nom_entreprise, responsable_id').eq('id', companyId).maybeSingle()
    const c = entreprise.data as { nom_entreprise: string; responsable_id: string | null } | null
    if (!c?.responsable_id) return
    const profil = await admin.from('profiles').select('email').eq('id', c.responsable_id).maybeSingle()
    const adresse = (profil.data as { email: string | null } | null)?.email
    if (!adresse) return
    await sendEmail({
      to: adresse,
      subject: `Demande d’aide après formation — ${c.nom_entreprise}`,
      text: [
        `${prenom ?? 'Un participant'} demande de l’aide après « ${e.titre} » (${c.nom_entreprise}).`,
        '',
        blocage ? `Ce qui bloque : ${blocage}` : 'Aucune précision donnée.',
        '',
        'Les réponses sont dans le dossier de l’entreprise, section « Ressources et suivi ».',
      ].join('\n'),
    })
  } catch {
    // La réponse est enregistrée : un message non parti ne bloque rien.
  }
}

/** Enregistre (ou modifie) la réponse du participant à sa relance. */
export async function repondreRelance(jeton: string, saisie: unknown): Promise<{ ok: true } | Echec> {
  const lu = lireReponseInput(saisie)
  if (!lu.ok) return lu
  if (!(await consumeRateLimit(`relance-reponse:${await currentClientIp()}`, REPONSES_PAR_IP))) return TROP
  const admin = createAdminClient()
  const cible = await lireDestinataireParJeton(admin, jeton, Date.now())
  if (!cible) return LIEN_INVALIDE

  const { error } = await admin
    .from('formation_relance_destinataires')
    .update({ ...lu.valeurs, repondu_le: new Date().toISOString() })
    .eq('id', cible.destinataire.id)
  if (error) return { ok: false, error: 'Votre réponse n’a pas pu être enregistrée. Réessayez dans un instant.' }

  // Un seul message par personne : pas de nouvel envoi si elle modifie une demande d'aide.
  if (lu.valeurs.reponse === 'aide' && cible.destinataire.reponse !== 'aide') {
    await prevenirResponsable(admin, cible.espace.id, cible.destinataire.prenom, lu.valeurs.tache)
  }
  return { ok: true }
}

/** Désinscrit l'adresse du participant de toutes les relances à venir. */
export async function seDesinscrire(jeton: string): Promise<{ ok: true } | Echec> {
  if (!(await consumeRateLimit(`relance-reponse:${await currentClientIp()}`, REPONSES_PAR_IP))) return TROP
  const admin = createAdminClient()
  const cible = await lireDestinataireParJeton(admin, jeton, Date.now())
  if (!cible) return LIEN_INVALIDE
  if (cible.destinataire.desinscrit) return { ok: true }
  const { error } = await admin.from('formation_desinscriptions').insert({ email: cible.destinataire.email.toLowerCase() })
  // 23505 : déjà désinscrit entre-temps, c'est le résultat voulu.
  if (error && (error as { code?: string }).code !== '23505') return { ok: false, error: 'Désinscription impossible. Réessayez dans un instant.' }
  return { ok: true }
}
