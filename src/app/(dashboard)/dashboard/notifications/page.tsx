export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Bell, BookOpen, CheckCircle, Clock, ListChecks, MonitorPlay, TrendingUp } from 'lucide-react'
import { lireParcours } from '@/lib/dashboard/parcours'
import type { Evenement } from '@/lib/dashboard/parcours-regles'

const ICONES: Record<Evenement['type'], { icone: React.ElementType; couleur: string }> = {
  inscription: { icone: BookOpen, couleur: '#3B82F6' },
  demande: { icone: Clock, couleur: '#F59E0B' },
  terminee: { icone: CheckCircle, couleur: '#10B981' },
  session: { icone: MonitorPlay, couleur: '#8B5CF6' },
  quiz: { icone: ListChecks, couleur: '#e97e42' },
  progression: { icone: TrendingUp, couleur: '#e97e42' },
}

const jour = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * « Notifications » : le fil des faits réels du compte (inscriptions,
 * progression, formations terminées, quiz, sessions Studia Live).
 */
export default async function NotificationsPage() {
  const parcours = await lireParcours()
  if (!parcours) redirect('/login')
  const fil = parcours.activite

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Notifications</h1>
        <p className="text-gray-500">Ce qui s’est passé sur votre compte, du plus récent au plus ancien.</p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3]">
        {fil.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="mx-auto mb-4 h-16 w-16 text-gray-300" />
            <h2 className="mb-2 text-lg font-semibold text-gray-600">Aucune notification</h2>
            <p className="text-gray-500">Vos inscriptions et votre progression s’afficheront ici.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#f0ebe3]">
            {fil.map((e) => {
              const { icone: Icone, couleur } = ICONES[e.type]
              const contenu = (
                <>
                  <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${couleur}15` }}>
                    <Icone className="h-6 w-6" style={{ color: couleur }} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-gray-800">{e.titre}</span>
                    <span className="block text-sm text-gray-600">{e.detail}</span>
                    <span className="block text-xs text-gray-500">{jour(e.date)}</span>
                  </span>
                </>
              )
              return (
                <li key={e.id}>
                  {e.lien ? (
                    <Link href={e.lien} className="flex items-start gap-4 p-4 transition-colors hover:bg-white">{contenu}</Link>
                  ) : (
                    <div className="flex items-start gap-4 p-4">{contenu}</div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
