'use client'

import { useState, useEffect } from 'react'
import { formatNumber } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuthContext } from '@/contexts/AuthContext'
import { DashboardFormations } from '@/components/dashboard/DashboardFormations'
import { DashboardLiveSessions } from '@/components/dashboard/DashboardLiveSessions'
import { DashboardLiveProgressions } from '@/components/dashboard/DashboardLiveProgressions'
import { LienEspaceFormateur } from '@/components/dashboard/LienEspaceFormateur'
import { getUserStudiaStats, type UserStudiaStats } from '@/lib/dashboard/stats'
import {
  Clock,
  Calendar,
  CheckCircle,
  TrendingUp,
  Flame,
  PlayCircle,
  Trophy,
  Award,
} from 'lucide-react'

export default function DashboardPage() {
  const router = useRouter()
  const { user, profile, isLoading: authLoading, isAuthenticated } = useAuthContext()
  const [periode, setPeriode] = useState<7 | 30>(7)
  const [stats, setStats] = useState<UserStudiaStats | null>(null)

  // Redirect si non authentifié
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login')
    }
  }, [authLoading, isAuthenticated, router])

  // Stats réelles de l'élève
  useEffect(() => {
    if (isAuthenticated) {
      getUserStudiaStats().then(setStats).catch(() => {})
    }
  }, [isAuthenticated])

  // Afficher un loader pendant la vérification d'authentification
  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#e97e42]"></div>
      </div>
    )
  }

  // Ne pas afficher le contenu si non authentifié
  if (!isAuthenticated) {
    return null
  }

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Utilisateur'

  const jours = (stats?.activity ?? []).slice(-periode)
  const totalActions = jours.reduce((n, j) => n + j.actions, 0)
  const joursActifs = jours.filter((j) => j.actions > 0).length
  const maxActions = Math.max(1, ...jours.map((j) => j.actions))
  const libelleJour = (iso: string) =>
    new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

  return (
    <div className="space-y-4 sm:space-y-6">
      <LienEspaceFormateur />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Statistiques Panel - Reorder on mobile: appears after courses */}
        <div className="bg-[#fbf8f3] rounded-2xl sm:rounded-3xl border border-[#f0ebe3] p-4 sm:p-6 order-2 lg:order-1">
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h2 className="text-base sm:text-lg font-bold text-gray-800">Statistique</h2>
            <Link href="/dashboard/skills" className="text-xs sm:text-sm text-gray-500 hover:text-[#e97e42] transition-colors">
              Voir tout
            </Link>
          </div>

          {/* User Profile */}
          <div className="flex flex-col items-center mb-4 sm:mb-6">
            <div className="relative mb-3 sm:mb-4">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-br from-[#e97e42]/20 to-[#d56a2e]/20 flex items-center justify-center text-3xl sm:text-4xl border-4 border-white shadow-lg">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={userName} className="w-full h-full rounded-full object-cover" />
                ) : (
                  '👤'
                )}
              </div>
              {stats && stats.completed > 0 && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 bg-gradient-to-r from-[#e97e42] to-[#d56a2e] text-white text-[10px] sm:text-xs px-2 sm:px-3 py-0.5 sm:py-1 rounded-full whitespace-nowrap">
                  {stats.completed} formation{stats.completed > 1 ? 's' : ''} terminée{stats.completed > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-gray-800 text-center">
              Bienvenue, {userName} 👋
            </h3>
          </div>

          {/* Progression moyenne sur les formations suivies */}
          <div className="mb-4 sm:mb-6">
            <div className="flex items-baseline gap-2 mb-2">
              <span className="text-3xl sm:text-4xl font-bold text-gray-800">{stats?.averageProgress ?? 0}%</span>
              <span className="text-gray-500 text-xs sm:text-sm">Progression moyenne</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden bg-gray-200">
              <div className="h-full bg-[#e97e42] rounded-full" style={{ width: `${stats?.averageProgress ?? 0}%` }} />
            </div>
            <p className="text-[10px] sm:text-xs text-gray-500 mt-1">
              {stats?.skillsAcquired ?? 0} compétence{(stats?.skillsAcquired ?? 0) > 1 ? 's' : ''} acquise{(stats?.skillsAcquired ?? 0) > 1 ? 's' : ''}
            </p>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Link href="/dashboard/courses" className="bg-white rounded-xl sm:rounded-2xl p-2 sm:p-4 text-center hover:shadow-md transition-shadow group">
              <div className="w-8 h-8 sm:w-10 sm:h-10 mx-auto mb-1 sm:mb-2 rounded-lg sm:rounded-xl bg-pink-50 flex items-center justify-center">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-pink-500" />
              </div>
              <p className="text-xl sm:text-2xl font-bold text-gray-800 group-hover:text-[#e97e42]">{stats?.inProgress ?? 0}</p>
              <p className="text-[10px] sm:text-xs text-gray-500">En cours</p>
            </Link>
            <Link href="/dashboard/courses" className="bg-white rounded-xl sm:rounded-2xl p-2 sm:p-4 text-center hover:shadow-md transition-shadow group">
              <div className="w-8 h-8 sm:w-10 sm:h-10 mx-auto mb-1 sm:mb-2 rounded-lg sm:rounded-xl bg-yellow-50 flex items-center justify-center">
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />
              </div>
              <p className="text-xl sm:text-2xl font-bold text-gray-800 group-hover:text-[#e97e42]">{stats?.notStarted ?? 0}</p>
              <p className="text-[10px] sm:text-xs text-gray-500">À démarrer</p>
            </Link>
            <Link href="/dashboard/certificates" className="bg-white rounded-xl sm:rounded-2xl p-2 sm:p-4 text-center hover:shadow-md transition-shadow group">
              <div className="w-8 h-8 sm:w-10 sm:h-10 mx-auto mb-1 sm:mb-2 rounded-lg sm:rounded-xl bg-[#fff7ed] flex items-center justify-center">
                <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-[#e97e42]" />
              </div>
              <p className="text-xl sm:text-2xl font-bold text-gray-800 group-hover:text-[#e97e42]">{stats?.completed ?? 0}</p>
              <p className="text-[10px] sm:text-xs text-gray-500">Terminés</p>
            </Link>
          </div>
        </div>

        {/* Center Column - Courses & Study Progress */}
        <div className="lg:col-span-2 space-y-4 sm:space-y-6 order-1 lg:order-2">
          {/* Mes formations — covers en cours ou suggestions */}
          <DashboardFormations />

          {/* Sessions présentielles Studia Live reliées au compte */}
          <DashboardLiveSessions />

          {/* Formations en ligne Studia Live : progression par formation */}
          <DashboardLiveProgressions />

          {/* Activité et prochaine étape */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {/* Activité réelle de l'élève, jour par jour */}
            <div className="bg-[#fbf8f3] rounded-2xl sm:rounded-3xl border border-[#f0ebe3] p-4 sm:p-6">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-base sm:text-lg font-bold text-gray-800">Mon activité</h2>
                <div className="flex rounded-lg border border-[#f0ebe3] bg-white p-0.5 text-xs sm:text-sm" role="group" aria-label="Période">
                  {([7, 30] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={periode === n}
                      onClick={() => setPeriode(n)}
                      className={`rounded-md px-2 py-0.5 font-medium transition-colors ${periode === n ? 'bg-[#e97e42] text-white' : 'text-gray-500 hover:text-[#a84d16]'}`}
                    >
                      {n} jours
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mb-3">
                {totalActions === 0
                  ? 'Aucune activité sur la période.'
                  : `${totalActions} action${totalActions > 1 ? 's' : ''} sur ${joursActifs} jour${joursActifs > 1 ? 's' : ''} : leçons, exercices, quiz, sessions.`}
              </p>
              <div
                className="flex items-end gap-[3px] h-28 sm:h-32"
                role="img"
                aria-label={`Activité des ${periode} derniers jours : ${totalActions} action${totalActions > 1 ? 's' : ''}`}
              >
                {jours.map((j) => (
                  <div key={j.jour} className="flex-1 h-full flex items-end" title={`${libelleJour(j.jour)} : ${j.actions} action${j.actions > 1 ? 's' : ''}`}>
                    <div
                      className={`w-full rounded-t ${j.actions > 0 ? 'bg-[#e97e42]' : 'bg-gray-200'}`}
                      style={{ height: j.actions > 0 ? `${Math.max(12, (j.actions / maxActions) * 100)}%` : '4px' }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[10px] sm:text-xs text-gray-500 mt-1">
                <span>{jours[0] ? libelleJour(jours[0].jour) : ''}</span>
                <span>Aujourd’hui</span>
              </div>
            </div>

            {/* Prochaine étape et derniers faits du compte */}
            <div className="bg-[#fbf8f3] rounded-2xl sm:rounded-3xl border border-[#f0ebe3] p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-gray-800 mb-3">Ma prochaine étape</h2>
              {stats?.next ? (
                <div className="rounded-xl bg-white border border-[#f0ebe3] p-3 sm:p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#a84d16]">
                    {stats.next.etat === 'en_cours' ? 'À continuer' : 'À démarrer'}
                  </p>
                  <p className="mt-0.5 font-semibold text-gray-900 line-clamp-2">{stats.next.titre}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-2 flex-1 bg-gray-200 rounded-full overflow-hidden">
                      <div className="h-full bg-[#e97e42] rounded-full" style={{ width: `${stats.next.avancement}%` }} />
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-[#a84d16]">{stats.next.avancement}%</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">{stats.next.detail}</p>
                  <Link
                    href={`/formations/${stats.next.slug}/suivre`}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e]"
                  >
                    <PlayCircle className="w-4 h-4" />
                    {stats.next.etat === 'en_cours' ? 'Reprendre' : 'Commencer'}
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl bg-white border border-[#f0ebe3] p-3 sm:p-4">
                  <p className="text-sm text-gray-600">
                    {stats && stats.completed > 0
                      ? 'Toutes vos formations sont terminées. Choisissez la suivante.'
                      : 'Vous ne suivez pas encore de formation.'}
                  </p>
                  <Link
                    href="/formations/en-ligne"
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e]"
                  >
                    Voir les formations
                  </Link>
                </div>
              )}

              {stats && stats.recent.length > 0 && (
                <>
                  <div className="mt-4 mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-700">Dernières activités</h3>
                    <Link href="/dashboard/notifications" className="text-xs text-gray-500 hover:text-[#e97e42]">Tout voir</Link>
                  </div>
                  <ul className="space-y-2">
                    {stats.recent.map((e) => (
                      <li key={e.id} className="text-xs sm:text-sm">
                        <span className="font-medium text-gray-800">{e.titre}</span>
                        <span className="text-gray-500"> · {libelleJour(e.date)}</span>
                        <span className="block truncate text-gray-500">{e.detail}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Stats Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <Link
          href="/dashboard/leaderboard"
          className="bg-[#fbf8f3] rounded-xl sm:rounded-2xl border border-[#f0ebe3] p-3 sm:p-4 flex items-center gap-2 sm:gap-3 hover:shadow-md hover:shadow-[#e97e42]/10 transition-all group"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-[#fff7ed] flex items-center justify-center flex-shrink-0">
            <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-[#e97e42]" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-2xl font-bold text-gray-800 group-hover:text-[#e97e42] truncate">{formatNumber(stats?.totalPoints ?? 0)}</p>
            <p className="text-xs sm:text-sm text-gray-500">Points totaux</p>
          </div>
        </Link>

        <Link
          href="/dashboard/leaderboard"
          className="bg-[#fbf8f3] rounded-xl sm:rounded-2xl border border-[#f0ebe3] p-3 sm:p-4 flex items-center gap-2 sm:gap-3 hover:shadow-md hover:shadow-[#e97e42]/10 transition-all group"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-orange-50 flex items-center justify-center flex-shrink-0">
            <Flame className="w-5 h-5 sm:w-6 sm:h-6 text-orange-500" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-2xl font-bold text-gray-800 group-hover:text-[#e97e42]">{stats?.streakDays ?? 0} <span className="text-sm sm:text-base font-normal">jours</span></p>
            <p className="text-xs sm:text-sm text-gray-500">Série active</p>
          </div>
        </Link>

        <Link
          href="/dashboard/skills"
          className="bg-[#fbf8f3] rounded-xl sm:rounded-2xl border border-[#f0ebe3] p-3 sm:p-4 flex items-center gap-2 sm:gap-3 hover:shadow-md hover:shadow-[#e97e42]/10 transition-all group"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-green-50 flex items-center justify-center flex-shrink-0">
            <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6 text-green-500" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-2xl font-bold text-green-600 group-hover:text-[#e97e42]">+{formatNumber(stats?.weeklyPoints ?? 0)}</p>
            <p className="text-xs sm:text-sm text-gray-500">Points cette semaine</p>
          </div>
        </Link>

        <Link
          href="/dashboard/certificates"
          className="bg-[#fbf8f3] rounded-xl sm:rounded-2xl border border-[#f0ebe3] p-3 sm:p-4 flex items-center gap-2 sm:gap-3 hover:shadow-md hover:shadow-[#e97e42]/10 transition-all group"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl bg-purple-50 flex items-center justify-center flex-shrink-0">
            <Award className="w-5 h-5 sm:w-6 sm:h-6 text-purple-500" />
          </div>
          <div className="min-w-0">
            <p className="text-lg sm:text-2xl font-bold text-gray-800 group-hover:text-[#e97e42]">{stats?.completed ?? 0}</p>
            <p className="text-xs sm:text-sm text-gray-500">Certificats</p>
          </div>
        </Link>
      </div>
    </div>
  )
}
