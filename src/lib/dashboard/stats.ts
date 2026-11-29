'use server'

import { lireParcours } from './parcours'
import type { EtatFormation } from './parcours-regles'

export interface UserStudiaStats {
  totalPoints: number
  weeklyPoints: number
  lessonsCompleted: number
  inProgress: number   // formations commencées non terminées
  notStarted: number   // inscrites, pas encore commencées
  completed: number    // formations terminées
  streakDays: number
  /** Moyenne des avancements de toutes les formations suivies, 0 à 100. */
  averageProgress: number
  /** Compétences acquises : objectifs des formations terminées. */
  skillsAcquired: number
  /** Avancement par formation, la plus avancée non terminée d'abord. */
  formations: { slug: string; titre: string; avancement: number; etat: EtatFormation }[]
}

/**
 * Stats réelles de l'élève connecté, agrégées sur toutes ses formations,
 * qu'elles se suivent dans le lecteur Academy ou sur Studia Live.
 */
export async function getUserStudiaStats(): Promise<UserStudiaStats | null> {
  const parcours = await lireParcours()
  if (!parcours) return null
  const { resume, formations } = parcours

  const ordre: Record<EtatFormation, number> = { en_cours: 0, a_demarrer: 1, terminee: 2 }
  return {
    totalPoints: resume.points,
    weeklyPoints: parcours.pointsSemaine,
    lessonsCompleted: formations.reduce((n, f) => n + f.leconsFaites, 0),
    inProgress: resume.enCours,
    notStarted: resume.aDemarrer,
    completed: resume.terminees,
    streakDays: parcours.serie,
    averageProgress: resume.progressionMoyenne,
    skillsAcquired: resume.competencesAcquises,
    formations: [...formations]
      .sort((a, b) => ordre[a.etat] - ordre[b.etat] || b.avancement - a.avancement)
      .map((f) => ({ slug: f.slug, titre: f.titre, avancement: f.avancement, etat: f.etat })),
  }
}
