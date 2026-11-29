// ============================================
// Classement par formation — « Score Studia »
// (serveur uniquement, lecture globale via admin client)
// ============================================

import { createAdminClient } from '@/lib/supabase/admin'
import { codeLiveActif } from '@/lib/studia-live/lancement'
import { anonymiser } from './leaderboard-regles'

const PTS_LESSON = 100
const PTS_COMPLETION = 500

export interface LeaderRow {
  user_id: string
  nom: string
  avatar_url: string | null
  lessons_done: number
  lessons_total: number
  completed: boolean
  best_quiz: number
  points: number
  rank: number
  weekly_points: number
  rank_change: number | null // + monte, - descend, null inconnu
  is_current: boolean
}

export interface FormationLeaderboard {
  formation: { id: string; titre: string; slug: string }
  lessons_total: number
  rows: LeaderRow[]
  me: LeaderRow | null
  /** Ce que comptent lessons_done / lessons_total ; « session » : rien. */
  unite: 'lecons' | 'exercices' | 'session'
  /** Comment les points sont calculés, en une phrase. */
  note: string
  /** Session Studia Live : nombre total de participants, comptes Academy ou non. */
  participants?: number
}

const NOTE_ACADEMY =
  'Score = leçons terminées ×100 + bonus formation complétée + meilleur score au quiz final. La tendance compare votre rang à la semaine précédente.'
const NOTE_LIVE =
  'Points gagnés sur Studia Live dans les exercices de cette formation. La tendance compare votre rang à la semaine précédente.'
const NOTE_SESSION =
  'Points et rangs obtenus pendant la session Studia Live. Seuls les participants qui ont un compte Studia Academy apparaissent.'

/** Numéro de semaine ISO « 2026-W23 ». */
function isoWeek(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export async function getFormationLeaderboard(
  formationId: string,
  currentUserId: string
): Promise<FormationLeaderboard | null> {
  const admin = createAdminClient()

  const { data: formation } = await admin
    .from('formations')
    .select('id, titre, slug, live_code')
    .eq('id', formationId)
    .maybeSingle()
  if (!formation) return null
  const codeLive = codeLiveActif(formation as { live_code: string | null })
  const fiche = { id: formation.id as string, titre: formation.titre as string, slug: formation.slug as string }
  const unite = codeLive ? ('exercices' as const) : ('lecons' as const)
  const note = codeLive ? NOTE_LIVE : NOTE_ACADEMY

  const { count: lessonsTotal } = await admin
    .from('formation_lessons')
    .select('*', { count: 'exact', head: true })
    .eq('formation_id', formationId)
  const total = lessonsTotal ?? 0

  // Inscrits (avec accès)
  const { data: enrollments } = await admin
    .from('formation_enrollments')
    .select('user_id, progress, status')
    .eq('formation_id', formationId)
    .in('status', ['active', 'completed'])
  const enrs = enrollments ?? []
  if (enrs.length === 0) {
    return { formation: fiche, lessons_total: total, rows: [], me: null, unite, note }
  }
  const userIds = enrs.map((e) => e.user_id as string)

  // Profils + meilleurs scores quiz + activité récente (7 j)
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
  const [{ data: profiles }, { data: quizzes }, { data: recentLessons }] = await Promise.all([
    admin.from('profiles').select('id, full_name, email, avatar_url').in('id', userIds),
    admin.from('formation_quiz_results').select('user_id, score, created_at').eq('formation_id', formationId).in('user_id', userIds),
    admin.from('lesson_completions').select('user_id, completed_at').eq('formation_id', formationId).in('user_id', userIds).gte('completed_at', since),
  ])

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name || (p.email as string)?.split('@')[0] || 'Élève']))
  const avatarById = new Map((profiles ?? []).map((p) => [p.id, (p.avatar_url as string) ?? null]))

  // Meilleur score quiz par user + points quiz récents (7 j)
  const bestQuiz = new Map<string, number>()
  const weeklyQuiz = new Map<string, number>()
  for (const q of quizzes ?? []) {
    const uid = q.user_id as string
    const sc = (q.score as number) ?? 0
    bestQuiz.set(uid, Math.max(bestQuiz.get(uid) ?? 0, sc))
    if ((q.created_at as string) >= since) weeklyQuiz.set(uid, (weeklyQuiz.get(uid) ?? 0) + sc)
  }
  // Leçons complétées cette semaine
  const weeklyLessons = new Map<string, number>()
  for (const l of recentLessons ?? []) {
    const uid = l.user_id as string
    weeklyLessons.set(uid, (weeklyLessons.get(uid) ?? 0) + 1)
  }

  // Construit les lignes (points)
  let rows: LeaderRow[] = enrs.map((e) => {
    const uid = e.user_id as string
    const done = ((e.progress as string[]) ?? []).length
    const completed = total > 0 && done >= total
    const best = bestQuiz.get(uid) ?? 0
    const points = done * PTS_LESSON + (completed ? PTS_COMPLETION : 0) + best
    const weekly = (weeklyLessons.get(uid) ?? 0) * PTS_LESSON + (weeklyQuiz.get(uid) ?? 0)
    return {
      user_id: uid,
      nom: nameById.get(uid) ?? 'Élève',
      avatar_url: avatarById.get(uid) ?? null,
      lessons_done: done,
      lessons_total: total,
      completed,
      best_quiz: best,
      points,
      rank: 0,
      weekly_points: weekly,
      rank_change: null,
      is_current: uid === currentUserId,
    }
  })

  // Formation suivie sur Studia Live : les points et l'avancement viennent
  // de live_progressions (exercices), pas du lecteur Academy.
  let totalAffiche = total
  if (codeLive) {
    const { data: lives } = await admin
      .from('live_progressions')
      .select('user_id, points, exercices_reussis, exercices_total')
      .eq('formation_code', codeLive)
      .in('user_id', userIds)
    const parEleve = new Map((lives ?? []).map((l) => [l.user_id as string, l]))
    totalAffiche = Math.max(0, ...(lives ?? []).map((l) => (l.exercices_total as number) ?? 0))
    rows = rows.map((r) => {
      const l = parEleve.get(r.user_id)
      const reussis = (l?.exercices_reussis as number) ?? 0
      return {
        ...r,
        lessons_done: reussis,
        lessons_total: totalAffiche,
        completed: totalAffiche > 0 && reussis >= totalAffiche,
        best_quiz: 0,
        points: (l?.points as number) ?? 0,
        weekly_points: 0,
      }
    })
  }

  rows.sort((a, b) => b.points - a.points || b.lessons_done - a.lessons_done)
  rows.forEach((r, i) => { r.rank = i + 1 })

  // Tendance de rang : compare au snapshot d'une semaine antérieure
  const week = isoWeek(new Date())
  const { data: snaps } = await admin
    .from('formation_leaderboard_snapshots')
    .select('user_id, points, iso_week')
    .eq('formation_id', formationId)
    .neq('iso_week', week)
    .order('created_at', { ascending: false })
  // Dernier snapshot connu par user (semaine antérieure)
  const prevPoints = new Map<string, number>()
  for (const s of snaps ?? []) {
    if (!prevPoints.has(s.user_id as string)) prevPoints.set(s.user_id as string, s.points as number)
  }
  if (prevPoints.size > 0) {
    // Rang précédent dérivé des points snapshot
    const prevSorted = [...prevPoints.entries()].sort((a, b) => b[1] - a[1])
    const prevRank = new Map(prevSorted.map(([uid], i) => [uid, i + 1]))
    rows = rows.map((r) => {
      const pr = prevRank.get(r.user_id)
      return { ...r, rank_change: pr ? pr - r.rank : null }
    })
  }

  // Upsert snapshot de la semaine courante (idempotent)
  await admin.from('formation_leaderboard_snapshots').upsert(
    rows.map((r) => ({ formation_id: formationId, user_id: r.user_id, iso_week: week, points: r.points })),
    { onConflict: 'formation_id,user_id,iso_week' }
  )

  // Les autres apprenants ne sortent du serveur que masqués.
  const vues = anonymiser(rows)
  return { formation: fiche, lessons_total: totalAffiche, rows: vues, me: vues.find((r) => r.is_current) ?? null, unite, note }
}

/**
 * Classement d'une session Studia Live, pour un élève qui y a participé :
 * points et rangs de la session, tels que Studia Live les a transmis.
 * Renvoie null si l'élève n'a pas participé à cette session.
 */
export async function getSessionLeaderboard(
  sessionCode: string,
  currentUserId: string
): Promise<FormationLeaderboard | null> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('live_participations')
    .select('user_id, session_titre, score, rang, nb_participants')
    .eq('session_code', sessionCode)
  const lignes = data ?? []
  const moi = lignes.find((l) => l.user_id === currentUserId)
  if (!moi) return null

  const ids = lignes.map((l) => l.user_id as string)
  const { data: profiles } = await admin.from('profiles').select('id, full_name, email, avatar_url').in('id', ids)
  const profil = new Map((profiles ?? []).map((p) => [p.id as string, p]))

  const rows: LeaderRow[] = lignes
    .map((l) => {
      const p = profil.get(l.user_id as string)
      return {
        user_id: l.user_id as string,
        nom: (p?.full_name as string) || (p?.email as string)?.split('@')[0] || 'Élève',
        avatar_url: (p?.avatar_url as string) ?? null,
        lessons_done: 0,
        lessons_total: 0,
        completed: false,
        best_quiz: 0,
        points: (l.score as number) ?? 0,
        rank: (l.rang as number | null) ?? 0,
        weekly_points: 0,
        rank_change: null,
        is_current: l.user_id === currentUserId,
      }
    })
    .sort((a, b) => b.points - a.points)
  // Sans rang transmis, on prend la place parmi les comptes reliés.
  rows.forEach((r, i) => { if (r.rank <= 0) r.rank = i + 1 })
  rows.sort((a, b) => a.rank - b.rank || b.points - a.points)

  const vues = anonymiser(rows)
  return {
    formation: { id: `session:${sessionCode}`, titre: moi.session_titre as string, slug: '' },
    lessons_total: 0,
    rows: vues,
    me: vues.find((r) => r.is_current) ?? null,
    unite: 'session',
    note: NOTE_SESSION,
    participants: (moi.nb_participants as number | null) ?? undefined,
  }
}
