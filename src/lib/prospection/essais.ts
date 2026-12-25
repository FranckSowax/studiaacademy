import { randomBytes } from 'node:crypto'
import { getAppConfig } from '@/lib/config/app-config'
import { essaiDisponible, ouvrirSurStudiaLive } from '@/lib/essais/ouverture'
import { etatEssai, FORMATION_ESSAI, HEURE_MS, type EtatEssai } from '@/lib/essais/regles'
import type { createAdminClient } from '@/lib/supabase/admin'

/**
 * Essai de 48 h de Clavier Express offert à un contact RH : un seul par contact, créé à l'envoi de
 * l'e-mail. Les 48 h partent de la première ouverture (voir lib/essais).
 */

type Admin = ReturnType<typeof createAdminClient>

export const DUREE_ESSAI_PROSPECT_MS = 48 * HEURE_MS
/** Un essai jamais commencé se ferme 30 jours après l'e-mail. */
export const EXPIRATION_JAMAIS_COMMENCE_MS = 30 * 24 * HEURE_MS

export interface EssaiProspect {
  id: string
  jeton: string
  contact_id: string
  live_code: string
  debut_le: string | null
  fin_le: string | null
  created_at: string
}

/** Comme l'essai des formateurs, plus « expire » : jamais commencé dans les 30 jours. */
export function etatEssaiProspect(e: Pick<EssaiProspect, 'fin_le' | 'created_at'>, maintenant: Date): EtatEssai | 'expire' {
  const etat = etatEssai(e, maintenant)
  return etat === 'pret' && maintenant.getTime() - new Date(e.created_at).getTime() > EXPIRATION_JAMAIS_COMMENCE_MS ? 'expire' : etat
}

const lien = (jeton: string) => `${getAppConfig().brand.siteUrl}/essai/${jeton}`

/**
 * Lien de l'essai d'un contact, créé au premier appel. Un essai pas encore commencé repart pour
 * 30 jours, puisqu'un nouvel e-mail le porte. Null si Studia Live n'est pas relié ou si l'écriture échoue.
 */
export async function lienEssaiProspect(admin: Admin, contactId: string): Promise<string | null> {
  if (!essaiDisponible()) return null
  const lire = async () => (await admin.from('prospect_essais').select('jeton, debut_le').eq('contact_id', contactId).maybeSingle()).data as Pick<EssaiProspect, 'jeton' | 'debut_le'> | null
  let essai = await lire()
  if (!essai) {
    const jeton = randomBytes(24).toString('base64url')
    const { error } = await admin.from('prospect_essais').insert({ jeton, contact_id: contactId, live_code: FORMATION_ESSAI.code })
    if (!error) return lien(jeton)
    // Créé entre-temps par un autre envoi : reprendre celui-là.
    essai = await lire()
    if (!essai) return null
  }
  if (!essai.debut_le) await admin.from('prospect_essais').update({ created_at: new Date().toISOString() }).eq('contact_id', contactId).is('debut_le', null)
  return lien(essai.jeton)
}

export async function lireEssaiProspect(admin: Admin, jeton: string): Promise<{ essai: EssaiProspect | null; erreur: boolean }> {
  const { data, error } = await admin.from('prospect_essais').select('*').eq('jeton', jeton).maybeSingle()
  return { essai: (data as EssaiProspect | null) ?? null, erreur: error !== null }
}

/** Ouvre l'essai de 48 h : l'adresse d'entrée sur Studia Live, ou null (essai fermé, Studia Live injoignable). */
export async function ouvrirEssaiProspect(admin: Admin, essai: EssaiProspect, maintenant: Date): Promise<string | null> {
  if (etatEssaiProspect(essai, maintenant) === 'expire') return null
  const { data } = await admin.from('prospect_contacts').select('nom').eq('id', essai.contact_id).maybeSingle()
  const nom = (data as { nom: string } | null)?.nom
  if (!nom) return null
  return ouvrirSurStudiaLive(admin, { table: 'prospect_essais', dureeMs: DUREE_ESSAI_PROSPECT_MS }, { ...essai, nom }, maintenant)
}
