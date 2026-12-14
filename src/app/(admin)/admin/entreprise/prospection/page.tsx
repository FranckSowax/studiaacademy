export const dynamic = 'force-dynamic'
// « Envoyer maintenant » publie le diagnostic puis envoie : quelques secondes au plus.
export const maxDuration = 60

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { PageProspection } from '@/components/admin/Prospection'
import { requireAdmin } from '@/lib/auth/require-admin'
import { envoiAutomatique, plafonds } from '@/lib/prospection/regles'
import { lireMessagesEnAttente, lireProspects } from '@/lib/prospection/service'
import { createAdminClient } from '@/lib/supabase/admin'

/** Admin — prospection : pipeline des entreprises prospectées et messages en attente. */
export default async function AdminProspectionPage() {
  await requireAdmin()
  const admin = createAdminClient()
  const [prospects, messages] = await Promise.all([lireProspects(admin), lireMessagesEnAttente(admin)])
  if (!prospects || !messages) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Lecture de la prospection impossible. La migration 20261222120000_prospection.sql est-elle appliquée ?
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <Link href="/admin/entreprise" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Entreprises
      </Link>
      <PageProspection prospects={prospects} messages={messages} envoiAuto={envoiAutomatique()} plafonds={plafonds()} />
    </div>
  )
}
