'use server'

import { lireEspacesDuCompte } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

/**
 * Espaces de ressources publiés des sessions suivies par le compte
 * connecté, par code de session. Ne renvoie que des identifiants d'espace.
 */
export async function lireMesEspaces(): Promise<Record<string, string>> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return {}
  return lireEspacesDuCompte(createAdminClient(), data.user.id)
}
