import { Clock, XCircle } from 'lucide-react'
import type { Avancement } from '@/lib/diagnostic-ia/collecte'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'
import type { SyntheseDirection as Synthese } from '@/lib/diagnostic-ia/synthese'
import { PartageQuestionnaire } from './PartageQuestionnaire'
import { SyntheseALaCloture, SyntheseDirection } from './SyntheseDirection'

interface Props {
  diagnostic: Diagnostic
  /**
   * Lien public, nombre de réponses et synthèse, pour un questionnaire publié ou clos.
   * WHY: `synthese` est l'objet agrégé calculé sur le serveur — jamais les réponses elles-mêmes.
   * Elle n'est calculée et affichée qu'une fois le questionnaire clos (null avant).
   * `syntheseIndisponible` : la lecture a échoué ; à ne pas confondre avec « pas assez de réponses ».
   */
  partage?: { lien: string; avancement: Avancement; synthese: Synthese | null; syntheseIndisponible: boolean }
}

/**
 * Ce que voit le gérant après sa demande : préparation, refus, puis le lien à partager
 * et le nombre de réponses une fois le questionnaire publié ; la synthèse à la clôture.
 *
 * @example
 * <SuiviDemande diagnostic={diagnostic} />
 * <SuiviDemande diagnostic={diagnostic} partage={{ lien: lienQuestionnaire(code), avancement, synthese, syntheseIndisponible: false }} />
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
        {/* WHY: la décision se prend ici sur le statut, pas sur ce qui est fourni — un questionnaire
            encore ouvert n'affiche jamais de synthèse, même si une synthèse arrivait par erreur. */}
        {!clos ? (
          <SyntheseALaCloture />
        ) : partage.syntheseIndisponible ? (
          <p role="status" className="rounded-2xl border border-[#f0ebe3] bg-white p-4 text-sm text-gray-700 sm:p-5">
            La synthèse est momentanément indisponible. Rechargez la page dans un instant.
          </p>
        ) : (
          <SyntheseDirection synthese={partage.synthese} />
        )}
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
