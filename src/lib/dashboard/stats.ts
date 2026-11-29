'use server'

import { lireParcours } from './parcours'
import { activiteParJour, prochaineEtape, type EtatFormation, type Evenement, type JourActivite } from './parcours-regles'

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
  /** Actions par jour sur les 30 derniers jours, du plus ancien au plus récent. */
  activity: JourActivite[]
  /** Formation à reprendre en priorité, ou null si tout est terminé ou rien n'est suivi. */
  next: { slug: string; titre: string; avancement: number; etat: EtatFormation; detail: string } | null
  /** Derniers faits du compte. */
  recent: Evenement[]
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
  const suite = prochaineEtape(formations)
  return {
    activity: activiteParJour(parcours.actions, 30),
    next: suite
      ? {
          slug: suite.slug,
          titre: suite.titre,
          avancement: suite.avancement,
          etat: suite.etat,
          detail: suite.surLive
            ? `${suite.live?.reussis ?? 0} exercices réussis sur ${suite.live?.total ?? 0}`
            : `${suite.leconsFaites} leçons terminées sur ${suite.leconsTotal}`,
        }
      : null,
    recent: parcours.activite.slice(0, 3),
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
