// ============================================
// Essai de 24 h — lectures et ouverture (service_role)
// ============================================

import { getAppConfig } from '@/lib/config/app-config'
import { ouvrirSurStudiaLive } from '@/lib/essais/ouverture'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import type { createAdminClient } from '@/lib/supabase/admin'
import { MIGRATION_PARCOURS } from './depots'
import { DUREE_ESSAI_MS } from './essais-regles'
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

export { essaiDisponible } from '@/lib/essais/ouverture'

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

/** Ouvre l'essai de 24 h d'un formateur : l'adresse d'entrée sur Studia Live, ou null. */
export const ouvrirEssai = (admin: Admin, essai: Essai, maintenant: Date) =>
  ouvrirSurStudiaLive(admin, { table: 'formateur_essais', dureeMs: DUREE_ESSAI_MS }, essai, maintenant)
