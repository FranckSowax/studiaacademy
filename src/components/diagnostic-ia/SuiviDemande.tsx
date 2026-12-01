import { Clock, XCircle } from 'lucide-react'
import type { Avancement } from '@/lib/diagnostic-ia/collecte'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'
import { PartageQuestionnaire } from './PartageQuestionnaire'

interface Props {
  diagnostic: Diagnostic
  /** Lien public et nombre de réponses, pour un questionnaire publié ou clos. */
  partage?: { lien: string; avancement: Avancement }
}

/**
 * Ce que voit le gérant après sa demande : préparation, refus, puis le lien à partager
 * et le nombre de réponses une fois le questionnaire publié.
 *
 * @example
 * <SuiviDemande diagnostic={diagnostic} />
 * <SuiviDemande diagnostic={diagnostic} partage={{ lien: lienQuestionnaire(code), avancement }} />
 */
export function SuiviDemande({ diagnostic, partage }: Props) {
  if (partage && (diagnostic.statut === 'publie' || diagnostic.statut === 'clos')) {
    const clos = diagnostic.statut === 'clos'
    return (
      <section className="space-y-4">
        <h2 className="font-heading text-xl font-bold text-gray-900">
          {clos ? 'Votre questionnaire est clos' : 'Votre questionnaire est en ligne'}
        </h2>
        <PartageQuestionnaire lien={partage.lien} entreprise={diagnostic.fiche.nom} avancement={partage.avancement} clos={clos} />
      </section>
    )
  }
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
