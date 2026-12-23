export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { ConditionsForm } from '@/components/admin/DepotActions'
import { FormateursOnglets } from '@/components/admin/FormateursOnglets'
import { requireAdmin } from '@/lib/auth/require-admin'
import { compterDepotsATraiter, lireConditions } from '@/lib/formateur/depots'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Conditions formateurs | Admin Studia' }

/** Admin — partage des ventes et usage des locaux proposés par défaut aux formateurs. */
export default async function AdminConditionsPage() {
  await requireAdmin()
  const admin = createAdminClient()
  const [{ conditions, erreur }, aTraiter] = await Promise.all([lireConditions(admin), compterDepotsATraiter(admin)])
  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Formateurs</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ces conditions pré-remplissent chaque nouvel accord. Vous pouvez les changer pour un formateur, dans son dossier.
        </p>
      </div>
      <FormateursOnglets actif="conditions" aTraiter={aTraiter} />
      {erreur ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{erreur}</p> : <ConditionsForm conditions={conditions} />}
    </div>
  )
}
