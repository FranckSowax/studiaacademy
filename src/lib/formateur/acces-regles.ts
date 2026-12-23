// ============================================
// Espace formateur — qui voit quoi (règles pures, sans E/S)
// ============================================

export interface ProfilAcces {
  /** Collaborateur actif au rôle « formateur », désigné par un admin. */
  formateur: boolean
}

export type SituationAcces = 'formateur' | 'refuse'

/**
 * Ce que le compte voit sur /professeur.
 * WHY: seul un formateur désigné entre dans l'espace. Un ancien profil
 * professeur (teacher_profiles) ne donne plus rien : la correction de copies
 * et les classes sont retirées de l'espace.
 *
 * @example
 * situationAcces({ formateur: false }) // 'refuse'
 */
export function situationAcces(profil: ProfilAcces): SituationAcces {
  return profil.formateur ? 'formateur' : 'refuse'
}

export type IconeMenu = 'accueil' | 'formations' | 'sessions' | 'participants' | 'ressources' | 'remuneration' | 'messages' | 'notifications'

/** Pastilles du menu : nombre d'éléments non lus par entrée (Notifications, Messages). */
export type CompteursMenu = Partial<Record<IconeMenu, number>>

export interface EntreeMenu {
  href: string
  label: string
  icone: IconeMenu
}

const ACCUEIL: EntreeMenu = { href: '/professeur', label: 'Vue d’ensemble', icone: 'accueil' }

const MODULES_FORMATEUR: EntreeMenu[] = [
  { href: '/professeur/formations', label: 'Mes formations', icone: 'formations' },
  { href: '/professeur/sessions', label: 'Mes sessions', icone: 'sessions' },
  { href: '/professeur/participants', label: 'Mes participants', icone: 'participants' },
  { href: '/professeur/ressources', label: 'Ressources', icone: 'ressources' },
  { href: '/professeur/remuneration', label: 'Rémunération', icone: 'remuneration' },
  { href: '/professeur/messages', label: 'Messages', icone: 'messages' },
  { href: '/professeur/notifications', label: 'Notifications', icone: 'notifications' },
]

/** Entrées du menu latéral : les modules formateur pour un formateur, l'accueil seul sinon. */
export function menuFormateur(profil: ProfilAcces): EntreeMenu[] {
  return profil.formateur ? [ACCUEIL, ...MODULES_FORMATEUR] : [ACCUEIL]
}
