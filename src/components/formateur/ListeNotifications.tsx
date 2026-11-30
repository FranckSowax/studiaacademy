'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Bell, CheckCircle, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { marquerNotificationLue, marquerToutesLues } from '@/lib/formateur/notifications-actions'
import type { NotificationFormateur } from '@/lib/formateur/notifications'

const ICONES = { info: Info, success: CheckCircle, warning: AlertTriangle, error: AlertTriangle } as const
const COULEURS = { info: 'text-blue-600', success: 'text-green-600', warning: 'text-amber-600', error: 'text-red-600' } as const

const quand = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })

/**
 * Notifications du formateur. Ouvrir une notification la marque comme lue.
 *
 * @example
 * <ListeNotifications notifications={notifications} nonLues={3} />
 */
export function ListeNotifications({ notifications, nonLues }: { notifications: NotificationFormateur[]; nonLues: number }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()

  const ouvrir = (n: NotificationFormateur) =>
    demarrer(async () => {
      if (!n.is_read) await marquerNotificationLue(n.id)
      // Seuls les liens internes à l'espace sont suivis.
      if (n.link?.startsWith('/professeur')) router.push(n.link)
      else router.refresh()
    })

  if (notifications.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#f0ebe3] p-8 text-center">
        <Bell className="mx-auto h-8 w-8 text-gray-300" />
        <p className="mt-2 text-sm text-gray-500">Aucune notification pour le moment.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {nonLues > 0 && (
        <Button size="sm" variant="outline" disabled={enCours} onClick={() => demarrer(async () => { await marquerToutesLues(); router.refresh() })}>
          Tout marquer comme lu
        </Button>
      )}
      <ul className="divide-y divide-[#f0ebe3] overflow-hidden rounded-2xl border border-[#f0ebe3] bg-white">
        {notifications.map((n) => {
          const Icone = ICONES[n.type] ?? Info
          return (
            <li key={n.id}>
              <button
                type="button"
                disabled={enCours}
                onClick={() => ouvrir(n)}
                className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#fbf8f3]', !n.is_read && 'bg-[#fff7ed]')}
              >
                <Icone className={cn('mt-0.5 h-5 w-5 shrink-0', COULEURS[n.type] ?? 'text-blue-600')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-900">
                    {n.title}
                    {!n.is_read && <span className="ml-2 rounded-full bg-[#e97e42] px-1.5 py-0.5 text-[10px] font-semibold text-white">Nouveau</span>}
                  </span>
                  {n.message && <span className="block text-sm text-gray-600">{n.message}</span>}
                  <span className="block text-xs text-gray-400">{quand(n.created_at)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
