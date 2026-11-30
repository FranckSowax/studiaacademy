export const dynamic = 'force-dynamic'
export const maxDuration = 60

import type { Metadata } from 'next'
import Link from 'next/link'
import { LiveAttribution } from '@/components/admin/LiveAttribution'
import { requireAdmin } from '@/lib/auth/require-admin'
import { listerToutesSessionsLive } from '@/lib/studia-live/attribution-api'
import { lireAttributions, lireFormateurs, rafraichirAttributions } from '@/lib/studia-live/attributions'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Attribution des sessions | Admin Studia Academy' }

/** Admin — attribuer les sessions Studia Live aux formateurs. */
export default async function AdminLiveAttributionPage() {
  // WHY: la page lit avec le service_role et appelle Studia Live : elle
  // vérifie le rôle elle-même, pas seulement le layout.
  await requireAdmin()
  const admin = createAdminClient()
  const [liste, formateurs, { attributions, erreur }] = await Promise.all([
    listerToutesSessionsLive(),
    lireFormateurs(admin),
    lireAttributions(admin),
  ])

  const probleme = !liste.ok ? liste.message : erreur
  if (probleme || !liste.ok) {
    return (
      <div className="space-y-3">
        <Link href="/admin/studia-live" className="text-sm text-gray-500 hover:text-gray-700">
          ← Sessions clôturées
        </Link>
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {probleme}
        </div>
      </div>
    )
  }

  await rafraichirAttributions(admin, attributions, liste.data)
  return (
    <LiveAttribution
      sessions={liste.data}
      formateurs={formateurs}
      attributions={attributions.map((a) => ({
        live_session_id: a.live_session_id,
        collaborator_id: a.collaborator_id,
        date_formation: a.date_formation,
      }))}
    />
  )
}
