export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { TableauRemunerationsFormateur, TuilesRemuneration } from '@/components/formateur/RemunerationFormateur'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireMesRemunerations } from '@/lib/formateur/remuneration'
import { remunerationsDuFormateur, totauxRemuneration } from '@/lib/formateur/remuneration-regles'
import { aujourdhuiLibreville } from '@/lib/formateur/sessions'

export const metadata: Metadata = { title: 'Rémunération | Studia Academy' }

/** Rémunération du formateur, en lecture seule : montants saisis par l'administration. */
export default async function RemunerationFormateurPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const { lignes, erreur } = await lireMesRemunerations(acces.fiche)

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Rémunération</h1>
        <p className="mt-1 text-sm text-gray-500">Ce que Studia Academy vous doit et vous a versé, en FCFA.</p>
      </div>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {erreur}
        </p>
      ) : (
        <>
          <TuilesRemuneration totaux={totauxRemuneration(lignes, aujourdhuiLibreville())} />
          <section>
            <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">Détail</h2>
            <TableauRemunerationsFormateur lignes={remunerationsDuFormateur(lignes)} />
          </section>
        </>
      )}
    </div>
  )
}
