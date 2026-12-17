export const dynamic = 'force-dynamic'

import { ConcoursAdmin } from '@/components/admin/ConcoursAdmin'
import { requireAdmin } from '@/lib/auth/require-admin'
import { aujourdhuiLibreville } from '@/lib/concours/regles'
import { lireInscriptions, lireTousConcours } from '@/lib/concours/service'
import { createAdminClient } from '@/lib/supabase/admin'

/** Admin — concours et certifications : fiches de l'agent Cléo et demandes de préparation. */
export default async function AdminConcoursPage() {
  await requireAdmin()
  const admin = createAdminClient()
  const [fiches, demandes] = await Promise.all([lireTousConcours(admin), lireInscriptions(admin)])
  if (!fiches || !demandes) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Lecture des concours impossible. Les migrations 20261229120000_concours.sql et 20261229130000_concours_seed.sql
        sont-elles appliquées ?
      </div>
    )
  }
  return <ConcoursAdmin fiches={fiches} demandes={demandes} aujourdHui={aujourdhuiLibreville()} />
}
