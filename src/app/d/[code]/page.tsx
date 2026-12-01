export const dynamic = 'force-dynamic'

import { notFound } from 'next/navigation'
import { Questionnaire } from '@/components/diagnostic-ia/questionnaire/Questionnaire'
import { estCode } from '@/lib/diagnostic-ia/code'
import { lireQuestionnairePublic } from '@/lib/diagnostic-ia/lecture'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata = { title: 'Où part votre temps ? — Studia Academy', robots: { index: false, follow: false } }

/** Questionnaire de diagnostic IA d'une entreprise : aucun compte, le code suffit. */
export default async function QuestionnairePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!estCode(code)) notFound()
  const lu = await lireQuestionnairePublic(createAdminClient(), code)
  if (lu.etat === 'introuvable') notFound()
  if (lu.etat === 'ferme') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fbf8f3] px-4 text-center">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-gray-900">Ce questionnaire est clos</h1>
          <p className="mt-2 text-gray-600">Merci à toutes celles et ceux qui ont répondu.</p>
        </div>
      </main>
    )
  }
  return <Questionnaire questionnaire={lu.questionnaire} />
}
