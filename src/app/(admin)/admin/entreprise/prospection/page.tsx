export const dynamic = 'force-dynamic'
// « Envoyer maintenant » publie le diagnostic puis envoie : quelques secondes au plus.
export const maxDuration = 60

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { PageProspection } from '@/components/admin/Prospection'
import { requireAdmin } from '@/lib/auth/require-admin'
import { envoiAutomatique, plafonds } from '@/lib/prospection/regles'
import { compteursRh, lireContactsRh } from '@/lib/prospection/rh'
import { lireMessagesEnAttente, lireProspects } from '@/lib/prospection/service'
import { createAdminClient } from '@/lib/supabase/admin'

/** Admin — prospection : pipeline des entreprises prospectées et messages en attente. `?canal=rh` ne garde que les prospects RH. */
export default async function AdminProspectionPage({ searchParams }: { searchParams: Promise<{ canal?: string }> }) {
  await requireAdmin()
  const vueRh = (await searchParams).canal === 'rh'
  const admin = createAdminClient()
  const [prospects, messages, contactsRh] = await Promise.all([lireProspects(admin), lireMessagesEnAttente(admin), vueRh ? lireContactsRh(admin) : null])
  if (!prospects || !messages) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Lecture de la prospection impossible. Les migrations 20261222120000_prospection.sql et 20270103120000_prospection_rh.sql sont-elles appliquées ?
      </div>
    )
  }
  const estRh = (p: (typeof prospects)[number]) => p.canal === 'rh_linkedin' || p.contacts.some((c) => c.rh)
  const idsRh = new Set(prospects.flatMap((p) => p.contacts.filter((c) => p.canal === 'rh_linkedin' || c.rh).map((c) => c.id)))
  return (
    <div className="space-y-4">
      <Link href="/admin/entreprise" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Entreprises
      </Link>
      <PageProspection
        prospects={vueRh ? prospects.filter(estRh) : prospects}
        messages={vueRh ? messages.filter((m) => m.contact_id && idsRh.has(m.contact_id)) : messages}
        envoiAuto={envoiAutomatique()}
        plafonds={plafonds()}
        rh={vueRh ? (contactsRh ? compteursRh(contactsRh) : 'indisponible') : undefined}
      />
    </div>
  )
}
