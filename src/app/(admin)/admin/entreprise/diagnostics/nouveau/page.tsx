import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { FormulaireDiagnostic } from '@/components/diagnostic-ia/FormulaireDiagnostic'
import { requireAdmin } from '@/lib/auth/require-admin'
import { SECTEURS_DIAGNOSTIC } from '@/lib/diagnostic-ia/secteurs'

/** Admin — diagnostic de prospection : l'entreprise et sa demande sont créées par l'équipe, sans compte client. */
export default async function NouveauDiagnosticProspectionPage() {
  await requireAdmin()
  return (
    <div className="space-y-6">
      <Link href="/admin/entreprise/diagnostics" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Diagnostics IA
      </Link>
      <div className="space-y-2">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Nouveau diagnostic de prospection</h1>
        <p className="max-w-2xl text-sm text-gray-600">
          Renseignez l&apos;entreprise à partir de la recherche commerciale. Ensuite : générer le questionnaire, le relire, le publier.
          À la publication, rien n&apos;est envoyé au prospect : le lien et un message d&apos;invitation prêt à relire s&apos;affichent ici.
        </p>
      </div>
      <FormulaireDiagnostic secteurs={SECTEURS_DIAGNOSTIC} contact={{ nom: '', email: '', telephone: '' }} prospection />
    </div>
  )
}
