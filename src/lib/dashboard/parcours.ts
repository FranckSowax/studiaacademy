import { createClient } from '@/lib/supabase/server'
import { codeLiveActif } from '@/lib/studia-live/lancement'
import {
  filActivite,
  resumer,
  serieDeJours,
  suivre,
  type Evenement,
  type FormationSuivie,
  type InscriptionBrute,
  type ResumeParcours,
  type SourcesActivite,
} from './parcours-regles'

export interface Parcours {
  formations: FormationSuivie[]
  resume: ResumeParcours
  activite: Evenement[]
  sessions: SourcesActivite['sessions']
  /** Jours consécutifs d'activité (leçons Academy ou série Studia Live). */
  serie: number
  /** Date de chaque action datée de l'élève : leçon terminée, quiz, session, progression Studia Live. */
  actions: string[]
  /** Points gagnés sur les 7 derniers jours dans le lecteur Academy. */
  pointsSemaine: number
}

interface FormationLue {
  id: string
  slug: string
  titre: string
  categorie: string | null
  cover_image: string | null
  objectifs: string[] | null
  live_code: string | null
}

type Ligne = Record<string, unknown>
const texte = (v: unknown) => (typeof v === 'string' && v ? v : null)
/** Lien externe affichable : https uniquement. */
function lienSur(v: unknown): string | null {
  const brut = texte(v)
  if (!brut) return null
  try {
    return new URL(brut).protocol === 'https:' ? brut : null
  } catch {
    return null
  }
}
const nombre = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/**
 * Lit tout le parcours de l'élève connecté : inscriptions, leçons, quiz,
 * avancement et sessions Studia Live. Renvoie null sans session.
 * Lecture avec la session de l'élève : la RLS ne laisse voir que ses lignes.
 */
export async function lireParcours(): Promise<Parcours | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const [{ data: inscriptions }, { data: quiz }, { data: lecons }, { data: lives }, { data: participations }] =
    await Promise.all([
      supabase
        .from('formation_enrollments')
        .select(
          'status, progress, requested_at, granted_at, completed_at, formations(id, slug, titre, categorie, cover_image, objectifs, live_code)'
        )
        .eq('user_id', user.id)
        .in('status', ['pending', 'active', 'completed']),
      supabase
        .from('formation_quiz_results')
        .select('formation_id, score, correct_count, total_questions, created_at')
        .eq('user_id', user.id),
      supabase.from('lesson_completions').select('completed_at').eq('user_id', user.id),
      supabase
        .from('live_progressions')
        .select('formation_code, points, niveau, exercices_reussis, exercices_total, serie_jours, source_mis_a_jour')
        .eq('user_id', user.id),
      supabase
        .from('live_participations')
        .select('id, session_titre, formation_label, date_formation, score, rang, nb_participants, lien_finale')
        .eq('user_id', user.id)
        .order('date_formation', { ascending: false }),
    ])

  const lignes = ((inscriptions ?? []) as Ligne[]).filter((l) => l.formations)
  const formationDe = (l: Ligne) => l.formations as unknown as FormationLue

  // Nombre de leçons par formation, en une seule lecture.
  const ids = lignes.map((l) => formationDe(l).id)
  const totalLecons = new Map<string, number>()
  if (ids.length > 0) {
    const { data } = await supabase.from('formation_lessons').select('formation_id').in('formation_id', ids)
    for (const l of (data ?? []) as Ligne[]) {
      const id = l.formation_id as string
      totalLecons.set(id, (totalLecons.get(id) ?? 0) + 1)
    }
  }

  const depuis = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
  const meilleurQuiz = new Map<string, { pourcentage: number; points: number }>()
  const passages: SourcesActivite['quiz'] = []
  let pointsQuizSemaine = 0
  for (const q of (quiz ?? []) as Ligne[]) {
    const id = q.formation_id as string
    const total = nombre(q.total_questions)
    const pourcentage = total > 0 ? Math.round((nombre(q.correct_count) / total) * 100) : 0
    const points = nombre(q.score)
    const avant = meilleurQuiz.get(id)
    meilleurQuiz.set(id, {
      pourcentage: Math.max(avant?.pourcentage ?? 0, pourcentage),
      points: Math.max(avant?.points ?? 0, points),
    })
    passages.push({ formation_id: id, pourcentage, date: texte(q.created_at) })
    if ((texte(q.created_at) ?? '') >= depuis) pointsQuizSemaine += points
  }

  const liveParCode = new Map(((lives ?? []) as Ligne[]).map((l) => [l.formation_code as string, l]))

  const formations: FormationSuivie[] = []
  const demandes: SourcesActivite['demandes'] = []
  for (const l of lignes) {
    const f = formationDe(l)
    if (l.status === 'pending') {
      demandes.push({ formation_id: f.id, titre: f.titre, slug: f.slug, demandeLe: texte(l.requested_at) })
      continue
    }
    const code = codeLiveActif(f)
    const live = code ? liveParCode.get(code) : undefined
    const brute: InscriptionBrute = {
      formation_id: f.id,
      slug: f.slug,
      titre: f.titre,
      categorie: f.categorie,
      cover: f.cover_image,
      objectifs: Array.isArray(f.objectifs) ? f.objectifs.filter((o): o is string => typeof o === 'string') : [],
      marqueeTerminee: l.status === 'completed',
      inscritLe: texte(l.granted_at) ?? texte(l.requested_at),
      termineeLe: texte(l.completed_at),
      leconsFaites: Array.isArray(l.progress) ? l.progress.length : 0,
      leconsTotal: totalLecons.get(f.id) ?? 0,
      meilleurQuiz: meilleurQuiz.get(f.id)?.pourcentage ?? null,
      pointsQuiz: meilleurQuiz.get(f.id)?.points ?? 0,
      surLive: code !== null,
      live: live
        ? {
            points: nombre(live.points),
            niveau: texte(live.niveau) ?? '',
            reussis: nombre(live.exercices_reussis),
            total: nombre(live.exercices_total),
            majLe: texte(live.source_mis_a_jour),
          }
        : null,
    }
    formations.push(suivre(brute))
  }

  const sessions: SourcesActivite['sessions'] = ((participations ?? []) as Ligne[]).map((p) => ({
    id: p.id as string,
    titre: texte(p.session_titre) ?? 'Session',
    formation: texte(p.formation_label),
    bilan: lienSur(p.lien_finale),
    date: texte(p.date_formation),
    score: nombre(p.score),
    rang: typeof p.rang === 'number' ? p.rang : null,
    participants: typeof p.nb_participants === 'number' ? p.nb_participants : null,
  }))

  const joursLecons = ((lecons ?? []) as Ligne[]).map((l) => texte(l.completed_at)).filter((d): d is string => !!d)
  const serieLive = Math.max(0, ...((lives ?? []) as Ligne[]).map((l) => nombre(l.serie_jours)))
  const leconsSemaine = joursLecons.filter((d) => d >= depuis).length

  const actions = [
    ...joursLecons,
    ...passages.map((q) => q.date),
    ...sessions.map((x) => x.date),
    ...formations.map((f) => (f.surLive && f.live && f.live.reussis > 0 ? f.live.majLe : null)),
  ].filter((d): d is string => !!d)

  return {
    formations,
    actions,
    resume: resumer(formations),
    activite: filActivite({ formations, demandes, sessions, quiz: passages }),
    sessions,
    serie: Math.max(serieDeJours(joursLecons), serieLive),
    pointsSemaine: leconsSemaine * 100 + pointsQuizSemaine,
  }
}
