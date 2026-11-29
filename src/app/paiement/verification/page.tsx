import type { Metadata } from 'next'
import { VerificationPaiement } from '@/components/paiement/VerificationPaiement'
import { REFERENCE_RE } from '@/lib/ebilling/rules'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Vérification du paiement | Studia Academy',
  robots: { index: false },
}

/**
 * Page où le client revient après la page de paiement. Son arrivée ici ne
 * prouve rien : c'est notre serveur qui vérifie le paiement et son montant.
 */
export default async function VerificationPaiementPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string | string[] }>
}) {
  const { ref } = await searchParams
  const reference = typeof ref === 'string' && REFERENCE_RE.test(ref) ? ref : null

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf8f3] px-4 py-10">
      <VerificationPaiement reference={reference} />
    </main>
  )
}
