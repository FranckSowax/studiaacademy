export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { FilMessages } from '@/components/formateur/FilMessages'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireMonFil } from '@/lib/formateur/messages'
import { envoyerMessageFormateur, marquerMessagesLusFormateur } from '@/lib/formateur/messages-actions'
import { compterNonLus, regrouperParJour } from '@/lib/formateur/messages-regles'
import { aujourdhuiLibreville } from '@/lib/formateur/sessions'

export const metadata: Metadata = { title: 'Messages | Studia Academy' }

/** Fil du formateur avec l'administration de Studia Academy. */
export default async function MessagesFormateurPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const { messages, erreur } = await lireMonFil(acces.fiche)

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Messages</h1>
        <p className="mt-1 text-sm text-gray-500">Une question sur une session ou un paiement ? Écrivez à l’équipe de Studia Academy.</p>
      </div>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {erreur}
        </p>
      ) : (
        <FilMessages
          jours={regrouperParJour(messages, 'formateur', { formateur: 'Vous', admin: 'Studia Academy' }, aujourdhuiLibreville())}
          nonLus={compterNonLus(messages, 'formateur')}
          envoyer={envoyerMessageFormateur}
          marquerLus={marquerMessagesLusFormateur}
          rafraichirAuto
          vide="Aucun message pour le moment. L’équipe vous répond ici."
        />
      )}
    </div>
  )
}
