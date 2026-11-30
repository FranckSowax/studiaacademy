// ============================================
// Espace formateur — accès du compte connecté (serveur uniquement)
// ============================================

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { ProfilAcces } from './acces-regles'

export interface FicheDuFormateur {
  collaboratorId: string
  nom: string
  /** Adresse de la fiche, en minuscules ; relie le formateur aux sessions qu'il a animées. */
  email: string | null
}

export interface AccesFormateur extends ProfilAcces {
  userId: string
  fiche: FicheDuFormateur | null
}

/**
 * Accès du compte connecté à l'espace formateur, ou null s'il n'est pas
 * connecté. Mis en cache pour la durée de la requête : le layout et la page
 * l'appellent tous deux.
 *
 * WHY: la fiche liée au compte l'emporte ; si elle existe mais n'est pas une
 * fiche formateur active, on ne retombe PAS sur la recherche par e-mail
 * (même règle que `ficheFormateur`, src/lib/studia-live/formateur.ts).
 *
 * @example
 * const acces = await lireAccesFormateur()
 * if (!acces?.formateur) notFound()
 */
export const lireAccesFormateur = cache(async (): Promise<AccesFormateur | null> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const admin = createAdminClient()
  const colonnes = 'id, full_name, email, role, is_active'
  const [liee, profilProf] = await Promise.all([
    admin.from('collaborators').select(colonnes).eq('user_id', user.id).maybeSingle(),
    admin.from('teacher_profiles').select('user_id').eq('user_id', user.id).maybeSingle(),
  ])

  let ligne = liee.data
  if (!ligne && !liee.error) {
    const email = user.email?.trim().toLowerCase()
    if (email && user.email_confirmed_at) {
      const parEmail = await admin.from('collaborators').select(colonnes).eq('email', email).is('user_id', null).maybeSingle()
      ligne = parEmail.data
    }
  }
  const estFormateur = Boolean(ligne && ligne.role === 'formateur' && ligne.is_active === true)

  return {
    userId: user.id,
    formateur: estFormateur,
    ancienProfesseur: Boolean(profilProf.data),
    fiche:
      estFormateur && ligne
        ? {
            collaboratorId: ligne.id as string,
            nom: ligne.full_name as string,
            email: ((ligne.email as string | null) ?? '').trim().toLowerCase() || null,
          }
        : null,
  }
})
