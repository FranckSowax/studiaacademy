// ============================================
// Essai d'une formation interactive — ouverture sur Studia Live (service_role)
// ============================================

import { configLancement, demanderTicket } from '@/lib/studia-live/lancement'
import type { createAdminClient } from '@/lib/supabase/admin'
import { adresseEssai, etatEssai } from './regles'

type Admin = ReturnType<typeof createAdminClient>

/** Ce qui distingue deux sortes d'essai : où il est enregistré et combien de temps il dure. */
export interface TypeEssai {
  table: 'formateur_essais' | 'prospect_essais'
  dureeMs: number
}

export interface EssaiOuvrable {
  id: string
  nom: string
  live_code: string
  fin_le: string | null
}

/** L'essai se propose seulement si la liaison avec Studia Live est configurée. */
export const essaiDisponible = () => configLancement() !== null

/**
 * Ouvre l'essai : renvoie l'adresse d'entrée sur Studia Live, ou null si
 * l'essai est terminé ou si Studia Live ne répond pas.
 * WHY: le ticket est demandé avant d'enregistrer le départ ; une panne de
 * Studia Live n'entame pas la durée de l'essai.
 *
 * @example
 * const adresse = await ouvrirSurStudiaLive(admin, { table: 'prospect_essais', dureeMs: 48 * HEURE_MS }, essai, new Date())
 */
export async function ouvrirSurStudiaLive(admin: Admin, type: TypeEssai, essai: EssaiOuvrable, maintenant: Date): Promise<string | null> {
  const config = configLancement()
  if (!config || etatEssai(essai, maintenant) === 'termine') return null
  const fin = essai.fin_le ? new Date(essai.fin_le) : new Date(maintenant.getTime() + type.dureeMs)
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
      .from(type.table)
      .update({ debut_le: maintenant.toISOString(), fin_le: fin.toISOString() })
      .eq('id', essai.id)
      .is('debut_le', null)
    // Sans départ enregistré, l'essai pourrait recommencer sans fin.
    if (error) return null
  }
  return adresse
}
