'use client'

import { useState, useEffect } from 'react'
import { formatNumber } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuthContext } from '@/contexts/AuthContext'
import { CarteSuivi } from '@/components/dashboard/CarteSuivi'
import { DashboardFormations } from '@/components/dashboard/DashboardFormations'
import { DashboardLiveSessions } from '@/components/dashboard/DashboardLiveSessions'
import { DashboardLiveProgressions } from '@/components/dashboard/DashboardLiveProgressions'
import { LienEspaceFormateur } from '@/components/dashboard/LienEspaceFormateur'
import { getUserStudiaStats, type UserStudiaStats } from '@/lib/dashboard/stats'
import { Award, CalendarCheck, CheckCircle, CircleDashed, Flame, GraduationCap, PlayCircle, TrendingUp, Trophy } from 'lucide-react'

const CARTE = 'bg-[#fbf8f3] rounded-2xl sm:rounded-3xl border border-[#f0ebe3] p-4 sm:p-6'
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Phrase d'accueil, écrite pour la situation réelle de l'élève. */
function accueil(stats: UserStudiaStats | null): string {
  if (!stats) return 'Voici où vous en êtes.'
  if (stats.totalFormations === 0) return 'Choisissez votre première formation pour commencer votre parcours.'
  const n = stats.next
  if (!n) return `Bravo : vos ${pluriel(stats.completed, 'formation')} sont terminées. Prêt·e pour la suivante ?`
  if (n.etat === 'a_demarrer') return `« ${n.titre} » vous attend. Lancez-vous, la première étape ne prend que quelques minutes.`
  if (n.avancement >= 75) return `Vous y êtes presque : plus que ${n.restant || 'quelques étapes'} pour terminer « ${n.titre} ».`
  return `Vous avez fait ${n.avancement} % de « ${n.titre} ». ${n.restant ? `Encore ${n.restant} pour la terminer.` : 'Continuez sur votre lancée.'}`
}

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

  const prenom = (profile?.full_name || user?.email?.split('@')[0] || '').trim().split(/\s+/)[0]

  const jours = (stats?.activity ?? []).slice(-periode)
  const totalActions = jours.reduce((n, j) => n + j.actions, 0)
  const joursActifs = jours.filter((j) => j.actions > 0).length
  const maxActions = Math.max(1, ...jours.map((j) => j.actions))
  const actifsSemaine = (stats?.activity ?? []).slice(-7).filter((j) => j.actions > 0).length
  const libelleJour = (iso: string) =>
    new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

  const next = stats?.next ?? null
  const serie = stats?.streakDays ?? 0

  const kpis = [
    {
      libelle: 'Ma progression', valeur: `${stats?.averageProgress ?? 0} %`, icone: TrendingUp, couleur: '#e97e42', href: '/dashboard/courses',
      detail: stats?.totalFormations ? `sur ${pluriel(stats.totalFormations, 'formation')}` : 'aucune formation suivie',
      barre: stats?.averageProgress ?? 0,
    },
    {
      libelle: 'Formations terminées', valeur: `${stats?.completed ?? 0}/${stats?.totalFormations ?? 0}`, icone: GraduationCap, couleur: '#8B5CF6',
      href: '/dashboard/certificates',
      detail: stats?.inProgress ? `${stats.inProgress} en cours` : stats?.notStarted ? `${stats.notStarted} à démarrer` : 'à vous de jouer',
    },
    {
      libelle: 'Compétences acquises', valeur: String(stats?.skillsAcquired ?? 0), icone: CheckCircle, couleur: '#10B981', href: '/dashboard/skills',
      detail: stats?.skillsInProgress ? `${stats.skillsInProgress} en cours d’acquisition` : 'validées à chaque formation terminée',
    },
    {
      libelle: 'Mes points', valeur: formatNumber(stats?.totalPoints ?? 0), icone: Trophy, couleur: '#F59E0B', href: '/dashboard/leaderboard',
      detail: stats?.weeklyPoints ? `+${formatNumber(stats.weeklyPoints)} cette semaine` : 'voir mon classement',
    },
    {
      libelle: 'Ma série', valeur: pluriel(serie, 'jour'), icone: Flame, couleur: '#F97316', href: '/dashboard/notifications',
      detail: serie > 0 ? 'd’affilée, ne la cassez pas' : 'revenez demain pour la lancer',
    },
    {
      libelle: 'Cette semaine', valeur: `${actifsSemaine}/7`, icone: CalendarCheck, couleur: '#3B82F6', href: '/dashboard/notifications',
      detail: actifsSemaine > 0 ? `${pluriel(actifsSemaine, 'jour')} d’activité` : 'pas encore d’activité',
    },
  ]

  return (
    <div className="space-y-4 sm:space-y-6">
      <LienEspaceFormateur />
      <CarteSuivi />

      {/* Accueil : où en est l'élève, et quoi faire maintenant */}
      <section aria-label="Votre situation" className={`${CARTE} flex flex-col gap-4 lg:flex-row lg:items-center`}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-full border-4 border-white bg-gradient-to-br from-[#e97e42]/20 to-[#d56a2e]/20 shadow-lg sm:h-20 sm:w-20">
            {profile?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element -- photo de profil hébergée hors du domaine d'images configuré
              <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-2xl font-extrabold text-[#a84d16]">
                {(prenom || 'É').charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">Bonjour{prenom ? ` ${prenom}` : ''} 👋</h1>
            <p className="mt-1 text-sm text-gray-600 sm:text-base">{accueil(stats)}</p>
          </div>
        </div>

        <div className="w-full rounded-2xl border border-[#f0ebe3] bg-white p-4 lg:w-96">
          {next ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#a84d16]">
                {next.etat === 'en_cours' ? 'Votre prochaine étape' : 'À démarrer'}
              </p>
              <p className="mt-0.5 line-clamp-2 font-semibold text-gray-900">{next.titre}</p>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`Avancement : ${next.avancement} %`}>
                  <div className="h-full rounded-full bg-[#e97e42]" style={{ width: `${next.avancement}%` }} />
                </div>
                <span className="text-sm font-semibold tabular-nums text-[#a84d16]">{next.avancement} %</span>
              </div>
              <p className="mt-1 text-xs text-gray-500">{next.detail}</p>
              <Link
                href={`/formations/${next.slug}/suivre`}
                className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e]"
              >
                <PlayCircle className="h-4 w-4" />
                {next.etat === 'en_cours' ? 'Reprendre ma formation' : 'Commencer'}
              </Link>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </section>

      {/* Indicateurs de l'élève */}
      <section aria-label="Vos indicateurs" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <Link
            key={k.libelle}
            href={k.href}
            className="group rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-3 transition-all hover:shadow-md hover:shadow-[#e97e42]/10 sm:rounded-3xl sm:p-4"
          >
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl sm:h-10 sm:w-10" style={{ backgroundColor: `${k.couleur}1a` }}>
              <k.icone className="h-5 w-5" style={{ color: k.couleur }} />
            </div>
            <p className="text-xl font-bold tabular-nums text-gray-900 group-hover:text-[#a84d16] sm:text-2xl">{k.valeur}</p>
            <p className="text-xs font-medium text-gray-700 sm:text-sm">{k.libelle}</p>
            {k.barre !== undefined && (
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200">
                <div className="h-full rounded-full bg-[#e97e42]" style={{ width: `${k.barre}%` }} />
              </div>
            )}
            <p className="mt-1 text-[11px] text-gray-500 sm:text-xs">{k.detail}</p>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        {/* Formations et sessions */}
        <div className="space-y-4 sm:space-y-6 lg:col-span-2">
          <DashboardFormations />
          <DashboardLiveSessions />
          <DashboardLiveProgressions />

          {/* Progression formation par formation */}
          {stats && stats.formations.length > 0 && (
            <section aria-labelledby="tb-progression" className={CARTE}>
              <div className="mb-3 flex items-center justify-between sm:mb-4">
                <h2 id="tb-progression" className="text-base font-bold text-gray-800 sm:text-lg">Ma progression par formation</h2>
                <Link href="/dashboard/courses" className="text-xs text-gray-500 transition-colors hover:text-[#e97e42] sm:text-sm">Voir tout</Link>
              </div>
              <ul className="space-y-3">
                {stats.formations.slice(0, 5).map((f) => (
                  <li key={f.slug}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs sm:text-sm">
                      <span className="truncate font-medium text-gray-700">{f.titre}</span>
                      <span className={`font-semibold tabular-nums ${f.etat === 'terminee' ? 'text-green-700' : 'text-[#a84d16]'}`}>
                        {f.etat === 'terminee' ? 'Terminée' : `${f.avancement} %`}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                      <div className={`h-full rounded-full ${f.etat === 'terminee' ? 'bg-green-500' : 'bg-[#e97e42]'}`} style={{ width: `${f.avancement}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Activité, compétences à venir, derniers faits */}
        <div className="space-y-4 sm:space-y-6">
          <section aria-labelledby="tb-activite" className={CARTE}>
            <div className="mb-1 flex items-center justify-between">
              <h2 id="tb-activite" className="text-base font-bold text-gray-800 sm:text-lg">Mon activité</h2>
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
            <p className="mb-3 text-xs text-gray-500 sm:text-sm">
              {totalActions === 0
                ? 'Aucune activité sur la période. Une leçon ou un exercice suffit pour relancer.'
                : `${pluriel(totalActions, 'action')} sur ${pluriel(joursActifs, 'jour')} : leçons, exercices, quiz, sessions.`}
            </p>
            <div
              className="flex h-28 items-end gap-[3px] sm:h-32"
              role="img"
              aria-label={`Activité des ${periode} derniers jours : ${pluriel(totalActions, 'action')}`}
            >
              {jours.map((j) => (
                <div key={j.jour} className="flex h-full flex-1 items-end" title={`${libelleJour(j.jour)} : ${pluriel(j.actions, 'action')}`}>
                  <div
                    className={`w-full rounded-t ${j.actions > 0 ? 'bg-[#e97e42]' : 'bg-gray-200'}`}
                    style={{ height: j.actions > 0 ? `${Math.max(12, (j.actions / maxActions) * 100)}%` : '4px' }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-gray-500 sm:text-xs">
              <span>{jours[0] ? libelleJour(jours[0].jour) : ''}</span>
              <span>Aujourd’hui</span>
            </div>
          </section>

          {next && next.objectifs.length > 0 && (
            <section aria-labelledby="tb-competences" className={CARTE}>
              <div className="mb-3 flex items-center justify-between">
                <h2 id="tb-competences" className="text-base font-bold text-gray-800 sm:text-lg">Ce que vous allez savoir faire</h2>
                <Link href="/dashboard/skills" className="text-xs text-gray-500 hover:text-[#e97e42] sm:text-sm">Mes compétences</Link>
              </div>
              <ul className="space-y-2">
                {next.objectifs.map((o) => (
                  <li key={o} className="flex items-start gap-2 text-sm text-gray-700">
                    <CircleDashed className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#e97e42]" />
                    {o}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-gray-500">Compétences validées quand vous terminez « {next.titre} ».</p>
            </section>
          )}

          {stats && stats.recent.length > 0 && (
            <section aria-labelledby="tb-recent" className={CARTE}>
              <div className="mb-3 flex items-center justify-between">
                <h2 id="tb-recent" className="text-base font-bold text-gray-800 sm:text-lg">Mes dernières activités</h2>
                <Link href="/dashboard/notifications" className="text-xs text-gray-500 hover:text-[#e97e42] sm:text-sm">Tout voir</Link>
              </div>
              <ul className="space-y-3">
                {stats.recent.map((e) => (
                  <li key={e.id} className="flex items-start gap-2 text-sm">
                    <Award className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#e97e42]" />
                    <span className="min-w-0">
                      <span className="font-medium text-gray-800">{e.titre}</span>
                      <span className="text-gray-500"> · {libelleJour(e.date)}</span>
                      <span className="block text-xs text-gray-500">{e.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
