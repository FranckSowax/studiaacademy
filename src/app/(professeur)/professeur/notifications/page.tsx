export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ListeNotifications } from '@/components/formateur/ListeNotifications'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireMesNotifications } from '@/lib/formateur/notifications'

export const metadata: Metadata = { title: 'Notifications | Studia Academy' }

/** Notifications du formateur : sessions attribuées, rappels, résultats. */
export default async function NotificationsFormateurPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur) redirect('/professeur')

  const { notifications, nonLues } = await lireMesNotifications()

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Notifications</h1>
        <p className="mt-1 text-sm text-gray-500">{nonLues > 0 ? `${nonLues} non ${nonLues > 1 ? 'lues' : 'lue'}` : 'Tout est lu.'}</p>
      </div>
      <ListeNotifications notifications={notifications} nonLues={nonLues} />
    </div>
  )
}
