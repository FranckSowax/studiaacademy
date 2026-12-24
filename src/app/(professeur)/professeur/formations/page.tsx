export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BadgeStatutDepot } from '@/components/formateur/BadgeStatutDepot'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireDepots, lireVentes } from '@/lib/formateur/depots'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Mes formations | Studia Academy' }

/** Formations proposées par le formateur connecté : étape, ventes et part. */
export default async function MesFormationsPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const admin = createAdminClient()
  const { depots, erreur } = await lireDepots(admin, { collaboratorId: acces.fiche.collaboratorId })
  const ventes = await Promise.all(depots.map((d) => lireVentes(admin, d)))

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-gray-900">Mes formations</h1>
          <p className="mt-1 text-sm text-gray-500">Vos formations proposées à Studia Academy et leurs ventes.</p>
        </div>
        <Link href="/formateurs#deposer" className="rounded-xl bg-[#a84d16] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#8a3d12]">
          Proposer une formation
        </Link>
      </div>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">Vos formations sont momentanément indisponibles.</p>
      ) : depots.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#f0ebe3] p-6 text-center text-sm text-gray-500">
          Aucune formation reliée à votre espace. Une formation proposée apparaît ici après la signature du protocole d’accord.
        </p>
      ) : (
        <ul className="space-y-3">
          {depots.map((d, i) => {
            const { ventes: v, erreur: illisible } = ventes[i]
            return (
              <li key={d.id} className="rounded-2xl border border-[#f0ebe3] bg-white p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-heading font-bold text-gray-900">{d.titre}</h2>
                  <BadgeStatutDepot statut={d.statut} />
                </div>
                {d.formation_id && (
                  <p className="mt-2 text-sm text-gray-700">
                    {illisible
                      ? 'Ventes momentanément indisponibles.'
                      : v.nombre === 0
                        ? 'Aucune vente pour le moment.'
                        : `${v.nombre} vente${v.nombre > 1 ? 's' : ''}, ${formatFcfa(v.total)}. Votre part : ${formatFcfa(v.part)}.`}
                  </p>
                )}
                <Link href={`/formateurs/suivi/${d.jeton}`} className="mt-2 inline-block text-sm font-medium text-[#a84d16] hover:underline">
                  Voir le dossier et le protocole
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-sm text-gray-500">
        Les montants qui vous sont versés sont dans <Link href="/professeur/remuneration" className="text-[#a84d16] hover:underline">Rémunération</Link>.
      </p>
    </div>
  )
}
