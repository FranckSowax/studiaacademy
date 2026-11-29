import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { RedirectionPaiement } from '@/components/paiement/RedirectionPaiement'
import { REFERENCE_RE } from '@/lib/ebilling/rules'
import { ouvrirPaiement } from '@/lib/ebilling/suivi'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Paiement Mobile Money | Studia Academy',
  robots: { index: false },
}

/**
 * Envoie le client sur la page de paiement avec la facture déjà créée (relue
 * en base). Rouvrir cette adresse ne crée pas de seconde facture.
 */
export default async function PortailPaiementPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params
  if (!REFERENCE_RE.test(reference)) notFound()

  const ouverture = await ouvrirPaiement(reference)
  if (!ouverture) notFound()
  if (ouverture.etat === 'verification') redirect(`/paiement/verification?ref=${encodeURIComponent(reference)}`)

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf8f3] px-4">
      <RedirectionPaiement postUrl={ouverture.postUrl} billId={ouverture.billId} callbackUrl={ouverture.callbackUrl} />
    </main>
  )
}
