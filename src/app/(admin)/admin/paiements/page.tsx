export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/auth/require-admin'
import { PaiementsManager } from '@/components/admin/PaiementsManager'
import { PERIODE_PAR_DEFAUT_JOURS, lirePaiements } from '@/lib/admin/paiements'

export const metadata: Metadata = { title: 'Paiements | Admin Studia Academy' }

const PERIODES_PERMISES = [7, 30, 90, 365]

export default async function AdminPaiementsPage({
  searchParams,
}: {
  searchParams: Promise<{ jours?: string }>
}) {
  // WHY: la page lit les registres de paiement avec le service_role : elle
  // vérifie le rôle elle-même, pas seulement le layout.
  await requireAdmin()
  const { jours: brut } = await searchParams
  const demande = Number(brut)
  const jours = PERIODES_PERMISES.includes(demande) ? demande : PERIODE_PAR_DEFAUT_JOURS

  const { lignes, depuis } = await lirePaiements(jours)

  return <PaiementsManager lignes={lignes} jours={jours} depuis={depuis} />
}
