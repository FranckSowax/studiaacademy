export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { TableParticipants } from '@/components/formateur/TableParticipants'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireParticipants } from '@/lib/formateur/sessions'

export const metadata: Metadata = { title: 'Mes participants | Studia Academy' }

/** Personnes formées au fil des sessions du formateur. */
export default async function MesParticipantsPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const { participants } = await lireParticipants(acces.fiche)

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Mes participants</h1>
        <p className="mt-1 text-sm text-gray-500">
          {participants.length} {participants.length > 1 ? 'personnes formées' : 'personne formée'} sur vos sessions clôturées.
        </p>
      </div>
      {participants.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#f0ebe3] p-6 text-center text-sm text-gray-500">
          Vos participants apparaîtront ici après la clôture de votre première session.
        </p>
      ) : (
        <TableParticipants participants={participants} />
      )}
    </div>
  )
}
