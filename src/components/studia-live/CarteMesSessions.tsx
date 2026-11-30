import { CalendarDays, CheckCircle } from 'lucide-react'
import { repartirMesSessions } from '@/lib/studia-live/attribution-regles'
import type { Attribution } from '@/lib/studia-live/attributions'

const date = (iso: string | null) =>
  iso
    ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : 'Date à préciser'

/**
 * Sessions Studia Live attribuées au formateur : celles à venir (les plus
 * proches d'abord), puis ses dernières sessions passées. Les sessions se
 * lancent depuis Studia Live, avec le bouton « Ouvrir Studia Live » voisin.
 *
 * @param aujourdhui date du jour (YYYY-MM-DD, Africa/Libreville), calculée par la page
 *
 * @example
 * <CarteMesSessions sessions={await lireMesSessions()} aujourdhui="2026-12-01" />
 */
export function CarteMesSessions({ sessions, aujourdhui }: { sessions: Attribution[]; aujourdhui: string }) {
  const { aVenir, passees } = repartirMesSessions(sessions, aujourdhui)

  return (
    <section className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold font-heading text-gray-900">
        <CalendarDays className="h-5 w-5 text-[#e97e42]" />
        Mes sessions
      </h2>

      {sessions.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">Aucune session ne vous est attribuée pour le moment.</p>
      ) : (
        <>
          <h3 className="mt-4 text-sm font-semibold text-gray-700">À venir</h3>
          {aVenir.length === 0 ? (
            <p className="mt-1 text-sm text-gray-500">Aucune session à venir.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#f0ebe3]">
              {aVenir.map((s) => (
                <li key={s.live_session_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-gray-900">{s.titre}</span>
                    <span className="block text-xs text-gray-500">
                      {date(s.date_formation)}
                      {s.formation_label ? ` · ${s.formation_label}` : ''}
                    </span>
                  </span>
                  <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 font-mono text-xs font-semibold text-[#a84d16]">
                    {s.statut_live === 'en_cours' ? 'En cours · ' : ''}
                    {s.code}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {passees.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold text-gray-700">Sessions passées</h3>
              <ul className="mt-2 space-y-1.5">
                {passees.map((s) => (
                  <li key={s.live_session_id} className="flex items-center gap-2 text-sm text-gray-600">
                    <CheckCircle className="h-4 w-4 shrink-0 text-green-600" />
                    <span className="truncate">{s.titre}</span>
                    <span className="shrink-0 text-xs text-gray-400">{date(s.date_formation)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
