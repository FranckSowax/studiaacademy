export const dynamic = 'force-dynamic'

import { ConcoursAdmin } from '@/components/admin/ConcoursAdmin'
import { requireAdmin } from '@/lib/auth/require-admin'
import { aujourdhuiLibreville } from '@/lib/concours/regles'
import { compterAlertes } from '@/lib/concours/alertes'
import { lireContactsInternes, lireInscriptions, lireTousConcours } from '@/lib/concours/service'
import { lireDossiers, lireModeEnvoi } from '@/lib/concours/suivi'
import { createAdminClient } from '@/lib/supabase/admin'

/** Admin — concours et certifications : fiches de l'agent Cléo et demandes de préparation. `?fiche=`, `?demande=` ou `?dossier=` ouvre la bonne ligne. */
export default async function AdminConcoursPage({ searchParams }: { searchParams: Promise<{ fiche?: string; demande?: string; dossier?: string }> }) {
  await requireAdmin()
  const { fiche, demande, dossier } = await searchParams
  const admin = createAdminClient()
  const [fiches, demandes, suivi, envoi, contacts, alertes] = await Promise.all([
    lireTousConcours(admin),
    lireInscriptions(admin),
    lireDossiers(admin),
    lireModeEnvoi(admin),
    lireContactsInternes(admin),
    compterAlertes(admin),
  ])
  if (!fiches || !demandes) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        Lecture des concours impossible. Les migrations 20261229120000_concours.sql et 20261229130000_concours_seed.sql
        sont-elles appliquées ?
      </div>
    )
  }
  return <ConcoursAdmin fiches={fiches} contacts={contacts} alertes={alertes} demandes={demandes} aujourdHui={aujourdhuiLibreville()} ouvrir={{ fiche, demande, dossier }} suivi={{ ...suivi, envoi }} />
}
