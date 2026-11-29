/**
 * Parcours réel d'un élève : règles pures, sans accès aux données.
 *
 * Une formation se suit soit dans le lecteur Academy (avancement = leçons
 * terminées), soit sur Studia Live (avancement = exercices réussis).
 * Toutes les pages de l'espace étudiant lisent le même calcul, pour
 * afficher partout les mêmes chiffres.
 */

export const PTS_LECON = 100
export const PTS_FORMATION_TERMINEE = 500

export type EtatFormation = 'a_demarrer' | 'en_cours' | 'terminee'

/** Ce que la base donne sur une inscription validée. */
export interface InscriptionBrute {
  formation_id: string
  slug: string
  titre: string
  categorie: string | null
  cover: string | null
  objectifs: string[]
  /** Inscription marquée terminée par l'équipe. */
  marqueeTerminee: boolean
  inscritLe: string | null
  termineeLe: string | null
  leconsFaites: number
  leconsTotal: number
  /** Meilleur résultat au quiz final, en pourcentage, ou null. */
  meilleurQuiz: number | null
  /** Points du meilleur quiz (barème du classement). */
  pointsQuiz: number
  /** Avancement Studia Live, si la formation s'y suit. */
  live: { points: number; niveau: string; reussis: number; total: number; majLe: string | null } | null
  surLive: boolean
}

export interface FormationSuivie extends InscriptionBrute {
  /** 0 à 100. */
  avancement: number
  etat: EtatFormation
  points: number
}

export interface ResumeParcours {
  total: number
  enCours: number
  aDemarrer: number
  terminees: number
  /** Moyenne des avancements, 0 à 100. */
  progressionMoyenne: number
  competencesAcquises: number
  competencesEnCours: number
  points: number
}

export interface DomaineCompetences {
  domaine: string
  acquises: number
  total: number
  /** Part acquise, 0 à 100. */
  taux: number
}

export interface Evenement {
  id: string
  type: 'inscription' | 'demande' | 'terminee' | 'session' | 'quiz' | 'progression'
  titre: string
  detail: string
  /** Date ISO de l'événement. */
  date: string
  lien: string | null
}

const borner = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

/** Avancement, état et points d'une formation suivie. */
export function suivre(brute: InscriptionBrute): FormationSuivie {
  let avancement: number
  if (brute.surLive) {
    const total = brute.live?.total ?? 0
    avancement = total > 0 ? borner(((brute.live?.reussis ?? 0) / total) * 100) : 0
  } else {
    avancement = brute.leconsTotal > 0 ? borner((brute.leconsFaites / brute.leconsTotal) * 100) : 0
  }
  if (brute.marqueeTerminee) avancement = 100

  const etat: EtatFormation = avancement >= 100 ? 'terminee' : avancement > 0 ? 'en_cours' : 'a_demarrer'
  const points = brute.surLive
    ? (brute.live?.points ?? 0)
    : brute.leconsFaites * PTS_LECON + (etat === 'terminee' ? PTS_FORMATION_TERMINEE : 0) + brute.pointsQuiz

  return { ...brute, avancement, etat, points }
}

const objectifsDe = (f: FormationSuivie) => f.objectifs.map((o) => o.trim()).filter(Boolean)

/** Chiffres clés du parcours. Une compétence = un objectif de formation. */
export function resumer(formations: FormationSuivie[]): ResumeParcours {
  const de = (etat: EtatFormation) => formations.filter((f) => f.etat === etat)
  const compter = (liste: FormationSuivie[]) => liste.reduce((n, f) => n + objectifsDe(f).length, 0)
  return {
    total: formations.length,
    enCours: de('en_cours').length,
    aDemarrer: de('a_demarrer').length,
    terminees: de('terminee').length,
    progressionMoyenne: formations.length
      ? Math.round(formations.reduce((s, f) => s + f.avancement, 0) / formations.length)
      : 0,
    competencesAcquises: compter(de('terminee')),
    competencesEnCours: compter(de('en_cours')),
    points: formations.reduce((s, f) => s + f.points, 0),
  }
}

/**
 * Compétences par domaine (catégorie de formation) : acquises quand la
 * formation est terminée, sur le total des formations suivies du domaine.
 */
export function parDomaine(formations: FormationSuivie[]): DomaineCompetences[] {
  const domaines = new Map<string, { acquises: number; total: number }>()
  for (const f of formations) {
    const n = objectifsDe(f).length
    if (n === 0) continue
    const cle = f.categorie?.trim() || 'Autres'
    const d = domaines.get(cle) ?? { acquises: 0, total: 0 }
    d.total += n
    if (f.etat === 'terminee') d.acquises += n
    domaines.set(cle, d)
  }
  return [...domaines.entries()]
    .map(([domaine, d]) => ({ domaine, ...d, taux: borner((d.acquises / d.total) * 100) }))
    .sort((a, b) => b.taux - a.taux || a.domaine.localeCompare(b.domaine, 'fr'))
}

export interface SourcesActivite {
  formations: FormationSuivie[]
  demandes: { formation_id: string; titre: string; slug: string; demandeLe: string | null }[]
  sessions: {
    id: string
    titre: string
    formation: string | null
    date: string | null
    score: number
    rang: number | null
    participants: number | null
    /** Adresse du bilan personnalisé de la session sur Studia Live, ou null. */
    bilan: string | null
  }[]
  quiz: { formation_id: string; pourcentage: number; date: string | null }[]
}

/** Fil d'activité de l'élève, du plus récent au plus ancien. Un fait sans date est ignoré. */
export function filActivite(sources: SourcesActivite, limite = 40): Evenement[] {
  const fil: Evenement[] = []
  const titres = new Map(sources.formations.map((f) => [f.formation_id, f]))

  for (const f of sources.formations) {
    const lien = `/formations/${f.slug}/suivre`
    if (f.inscritLe) {
      fil.push({
        id: `inscription-${f.formation_id}`, type: 'inscription', titre: 'Inscription validée',
        detail: `Votre accès à « ${f.titre} » est ouvert.`, date: f.inscritLe, lien,
      })
    }
    if (f.etat === 'terminee' && (f.termineeLe ?? f.live?.majLe)) {
      fil.push({
        id: `terminee-${f.formation_id}`, type: 'terminee', titre: 'Formation terminée',
        detail: `Vous avez terminé « ${f.titre} ».`, date: (f.termineeLe ?? f.live?.majLe) as string,
        lien: '/dashboard/skills',
      })
    } else if (f.surLive && f.live?.majLe && f.live.reussis > 0) {
      fil.push({
        id: `progression-${f.formation_id}`, type: 'progression', titre: 'Progression enregistrée',
        detail: `« ${f.titre} » : ${f.live.reussis} exercice${f.live.reussis > 1 ? 's' : ''} réussi${f.live.reussis > 1 ? 's' : ''} sur ${f.live.total}.`,
        date: f.live.majLe, lien,
      })
    }
  }

  for (const d of sources.demandes) {
    if (!d.demandeLe) continue
    fil.push({
      id: `demande-${d.formation_id}`, type: 'demande', titre: 'Demande d’inscription envoyée',
      detail: `« ${d.titre} » : en attente de validation par l’équipe.`, date: d.demandeLe,
      lien: `/formations/en-ligne/${d.slug}`,
    })
  }

  for (const s of sources.sessions) {
    if (!s.date) continue
    const rang = s.rang && s.participants ? `, ${s.rang}${s.rang === 1 ? 'er' : 'e'} sur ${s.participants}` : ''
    fil.push({
      id: `session-${s.id}`, type: 'session', titre: 'Session Studia Live',
      detail: `« ${s.titre} » : ${s.score} point${s.score > 1 ? 's' : ''}${rang}.`, date: s.date, lien: '/dashboard/documents',
    })
  }

  sources.quiz.forEach((q, i) => {
    const f = titres.get(q.formation_id)
    if (!q.date || !f) return
    fil.push({
      id: `quiz-${q.formation_id}-${i}`, type: 'quiz', titre: 'Quiz final passé',
      detail: `« ${f.titre} » : ${q.pourcentage} % de bonnes réponses.`, date: q.date, lien: '/dashboard/skills',
    })
  })

  return fil.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limite)
}

/** Série de jours consécutifs d'activité, jusqu'à aujourd'hui ou hier. */
export function serieDeJours(jours: Iterable<string>, maintenant: Date = new Date()): number {
  const actifs = new Set([...jours].map((j) => j.slice(0, 10)))
  const sonde = new Date(maintenant)
  if (!actifs.has(sonde.toISOString().slice(0, 10))) sonde.setUTCDate(sonde.getUTCDate() - 1)
  let serie = 0
  while (actifs.has(sonde.toISOString().slice(0, 10))) {
    serie++
    sonde.setUTCDate(sonde.getUTCDate() - 1)
  }
  return serie
}

export interface JourActivite {
  /** Jour au format AAAA-MM-JJ (UTC). */
  jour: string
  /** Nombre d'actions ce jour-là : leçons terminées, quiz, sessions, progression Studia Live. */
  actions: number
}

/** Actions par jour sur les `nbJours` derniers jours, du plus ancien au plus récent, jours vides compris. */
export function activiteParJour(dates: Iterable<string>, nbJours: number, maintenant: Date = new Date()): JourActivite[] {
  const parJour = new Map<string, number>()
  for (const d of dates) {
    const jour = d.slice(0, 10)
    parJour.set(jour, (parJour.get(jour) ?? 0) + 1)
  }
  const jours: JourActivite[] = []
  for (let i = nbJours - 1; i >= 0; i--) {
    const d = new Date(maintenant)
    d.setUTCDate(d.getUTCDate() - i)
    const jour = d.toISOString().slice(0, 10)
    jours.push({ jour, actions: parJour.get(jour) ?? 0 })
  }
  return jours
}

/** Formation à reprendre en priorité : la plus avancée en cours, sinon la première à démarrer. */
export function prochaineEtape(formations: FormationSuivie[]): FormationSuivie | null {
  const enCours = formations.filter((f) => f.etat === 'en_cours').sort((a, b) => b.avancement - a.avancement)
  return enCours[0] ?? formations.find((f) => f.etat === 'a_demarrer') ?? null
}
