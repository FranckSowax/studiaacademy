import { Clock, XCircle } from 'lucide-react'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'

/**
 * Ce que voit le gérant tant que son questionnaire n'est pas publié.
 *
 * @example
 * <SuiviDemande diagnostic={diagnostic} />
 */
export function SuiviDemande({ diagnostic }: { diagnostic: Diagnostic }) {
  if (diagnostic.statut === 'refuse') {
    return (
      <div role="status" className="rounded-3xl border border-red-200 bg-red-50 p-8 text-center">
        <XCircle className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
        <h2 className="mt-3 font-heading text-xl font-bold text-gray-900">Votre demande n&apos;a pas été retenue</h2>
        {diagnostic.motif_refus && <p className="mt-2 text-sm text-gray-700">{diagnostic.motif_refus}</p>}
        <p className="mt-2 text-sm text-gray-600">Vous pouvez envoyer une nouvelle demande ci-dessous.</p>
      </div>
    )
  }
  return (
    <div role="status" className="rounded-3xl border border-[#f0ebe3] bg-white p-8 text-center">
      <Clock className="mx-auto h-10 w-10 text-[#e97e42]" aria-hidden="true" />
      <h2 className="mt-3 font-heading text-xl font-bold text-gray-900">Votre questionnaire est en préparation</h2>
      <p className="mt-2 text-sm text-gray-600">
        Notre équipe écrit le questionnaire de {diagnostic.fiche.nom} à partir de votre secteur et de vos{' '}
        {diagnostic.fiche.departements.length} département{diagnostic.fiche.departements.length > 1 ? 's' : ''}, puis le relit.
        Vous recevrez le lien à partager à vos équipes par e-mail et sur WhatsApp.
      </p>
    </div>
  )
}
