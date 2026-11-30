export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SessionsAnimees, SessionsAVenir } from '@/components/formateur/ListeSessions'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { aujourdhuiLibreville, lireSessionsAnimees, lireSessionsAVenir } from '@/lib/formateur/sessions'

export const metadata: Metadata = { title: 'Mes sessions | Studia Academy' }

/** Sessions du formateur : à venir (les plus proches d'abord), puis passées. */
export default async function MesSessionsPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const [aVenir, { sessions: animees, indisponible }] = await Promise.all([
    lireSessionsAVenir(acces.fiche, aujourdhuiLibreville()),
    lireSessionsAnimees(acces.fiche),
  ])

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Mes sessions</h1>
        <p className="mt-1 text-sm text-gray-500">Les sessions se préparent et se lancent dans Studia Live ; leurs résultats arrivent ici après la clôture.</p>
      </div>
      {!acces.fiche.email && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Votre fiche n’a pas d’adresse e-mail : vos sessions animées ne peuvent pas vous être rattachées. Demandez à
          l’administration de la compléter.
        </p>
      )}
      {indisponible && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Les résultats de vos sessions arrivent ici après leur première synchronisation avec Studia Live.
        </p>
      )}
      <section>
        <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">À venir ({aVenir.length})</h2>
        <SessionsAVenir sessions={aVenir} vide="Aucune session ne vous est attribuée pour le moment." />
      </section>
      <section>
        <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">Passées ({animees.length})</h2>
        <SessionsAnimees sessions={animees} vide="Vos sessions clôturées apparaîtront ici avec leurs résultats." />
      </section>
    </div>
  )
}
