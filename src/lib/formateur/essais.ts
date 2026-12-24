// ============================================
// Essai de 24 h — lectures et ouverture (service_role)
// ============================================

import { getAppConfig } from '@/lib/config/app-config'
import { configLancement, demanderTicket } from '@/lib/studia-live/lancement'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import type { createAdminClient } from '@/lib/supabase/admin'
import { MIGRATION_PARCOURS } from './depots'
import { adresseEssai, DUREE_ESSAI_MS, etatEssai } from './essais-regles'
import { INDISPONIBLE } from './remuneration'

type Admin = ReturnType<typeof createAdminClient>

export interface Essai {
  id: string
  jeton: string
  nom: string
  telephone: string
  src: string | null
  live_code: string
  debut_le: string | null
  fin_le: string | null
  created_at: string
}

export const lienEssai = (jeton: string) => `${getAppConfig().brand.siteUrl}/formateurs/essai/${jeton}`

/** L'essai se propose seulement si la liaison avec Studia Live est configurée. */
export const essaiDisponible = () => configLancement() !== null

export async function lireEssai(admin: Admin, jeton: string): Promise<{ essai: Essai | null; erreur: boolean }> {
  const { data, error } = await admin.from('formateur_essais').select('*').eq('jeton', jeton).maybeSingle()
  return { essai: (data as Essai | null) ?? null, erreur: error !== null }
}

/** Essais demandés, les plus récents d'abord. */
export async function lireEssais(admin: Admin): Promise<{ essais: Essai[]; erreur: string | null }> {
  const { data, error } = await admin.from('formateur_essais').select('*').order('created_at', { ascending: false }).limit(500)
  if (error) return { essais: [], erreur: TABLE_ABSENTE.has(error.code) ? MIGRATION_PARCOURS : INDISPONIBLE }
  return { essais: (data ?? []) as Essai[], erreur: null }
}

/**
 * Ouvre l'essai : renvoie l'adresse d'entrée sur Studia Live, ou null si
 * l'essai est terminé ou si Studia Live ne répond pas.
 * WHY: le ticket est demandé avant d'enregistrer le départ ; une panne de
 * Studia Live n'entame pas les 24 h.
 *
 * @example
 * const adresse = await ouvrirEssai(admin, essai, new Date())
 */
export async function ouvrirEssai(admin: Admin, essai: Essai, maintenant: Date): Promise<string | null> {
  const config = configLancement()
  if (!config || etatEssai(essai, maintenant) === 'termine') return null
  const fin = essai.fin_le ? new Date(essai.fin_le) : new Date(maintenant.getTime() + DUREE_ESSAI_MS)
  const adresse = await demanderTicket(config, {
    email: adresseEssai(essai.id),
    prenom: essai.nom.split(/\s+/)[0].slice(0, 60),
    academyUserId: essai.id,
    formationCode: essai.live_code,
    accesJusqua: fin,
  })
  if (!adresse) return null
  if (!essai.fin_le) {
    const { error } = await admin
      .from('formateur_essais')
      .update({ debut_le: maintenant.toISOString(), fin_le: fin.toISOString() })
      .eq('id', essai.id)
      .is('debut_le', null)
    // Sans départ enregistré, l'essai pourrait recommencer sans fin.
    if (error) return null
  }
  return adresse
}
