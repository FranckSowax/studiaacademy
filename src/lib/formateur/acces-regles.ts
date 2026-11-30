// ============================================
// Espace formateur — qui voit quoi (règles pures, sans E/S)
// ============================================

export interface ProfilAcces {
  /** Collaborateur actif au rôle « formateur », désigné par un admin. */
  formateur: boolean
  /** A activé autrefois le mode professeur en libre-service (teacher_profiles). */
  ancienProfesseur: boolean
}

export type SituationAcces = 'formateur' | 'outils_scolaires' | 'refuse'

/**
 * Ce que le compte voit sur /professeur.
 * WHY: le mode professeur en libre-service n'est plus proposé ; il ne donne
 * plus que l'accès aux outils scolaires déjà utilisés, jamais aux modules
 * formateur.
 *
 * @example
 * situationAcces({ formateur: false, ancienProfesseur: true }) // 'outils_scolaires'
 */
export function situationAcces(profil: ProfilAcces): SituationAcces {
  if (profil.formateur) return 'formateur'
  return profil.ancienProfesseur ? 'outils_scolaires' : 'refuse'
}

export type IconeMenu = 'accueil' | 'sessions' | 'participants' | 'ressources' | 'notifications' | 'correction' | 'classes'

export interface EntreeMenu {
  href: string
  label: string
  icone: IconeMenu
}

const ACCUEIL: EntreeMenu = { href: '/professeur', label: 'Vue d’ensemble', icone: 'accueil' }

const MODULES_FORMATEUR: EntreeMenu[] = [
  { href: '/professeur/sessions', label: 'Mes sessions', icone: 'sessions' },
  { href: '/professeur/participants', label: 'Mes participants', icone: 'participants' },
  { href: '/professeur/ressources', label: 'Ressources', icone: 'ressources' },
  { href: '/professeur/notifications', label: 'Notifications', icone: 'notifications' },
]

const OUTILS_SCOLAIRES: EntreeMenu[] = [
  { href: '/professeur/correction', label: 'Correction de copies', icone: 'correction' },
  { href: '/professeur/classes', label: 'Mes classes', icone: 'classes' },
]

/** Entrées du menu latéral : modules formateur, et rubrique « Outils scolaires ». */
export function menuFormateur(profil: ProfilAcces): { principal: EntreeMenu[]; scolaire: EntreeMenu[] } {
  return {
    principal: profil.formateur ? [ACCUEIL, ...MODULES_FORMATEUR] : [ACCUEIL],
    scolaire: profil.ancienProfesseur ? OUTILS_SCOLAIRES : [],
  }
}
