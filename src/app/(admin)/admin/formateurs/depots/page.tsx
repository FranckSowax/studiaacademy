export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { FormateursOnglets } from '@/components/admin/FormateursOnglets'
import { BadgeStatutDepot } from '@/components/formateur/BadgeStatutDepot'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireConditions, lireDepots } from '@/lib/formateur/depots'
import { estATraiter, estStatutDepot, LIBELLES_FORMULE, LIBELLES_STATUT_DEPOT, STATUTS_DEPOT } from '@/lib/formateur/depots-regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Formations proposées | Admin Studia' }

const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Libreville' })

/** Admin — les formations proposées par les formateurs, de l'entretien à la vente. */
export default async function AdminDepotsPage({ searchParams }: { searchParams: Promise<{ statut?: string }> }) {
  await requireAdmin()
  const { statut } = await searchParams
  const admin = createAdminClient()
  const [{ depots, erreur }, { conditions, erreur: erreurConditions }] = await Promise.all([lireDepots(admin), lireConditions(admin)])

  const aTraiter = depots.filter(estATraiter)
  const filtre = statut === 'a-traiter' || estStatutDepot(statut) ? statut : null
  const lignes = filtre === 'a-traiter' ? aTraiter : filtre ? depots.filter((d) => d.statut === filtre) : depots
  const filtres = [
    { cle: null, label: 'Toutes', nombre: depots.length },
    { cle: 'a-traiter', label: 'À traiter', nombre: aTraiter.length },
    ...STATUTS_DEPOT.map((s) => ({ cle: s as string, label: LIBELLES_STATUT_DEPOT[s], nombre: depots.filter((d) => d.statut === s).length })),
  ].filter((f) => f.nombre > 0 || f.cle === filtre || f.cle === null)

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Formateurs</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Les formations proposées sur{' '}
          <Link href="/formateurs" target="_blank" className="text-[#a84d16] hover:underline">la page formateurs</Link>, de l’entretien à la vente.
        </p>
      </div>
      <FormateursOnglets actif="depots" aTraiter={aTraiter.length} />

      {erreur ? (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{erreur}</p>
      ) : (
        <>
          {!erreurConditions && (conditions.part_en_ligne_pct === null || conditions.part_presentiel_pct === null || conditions.locaux_mode === null) && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Une partie des conditions n’est pas encore fixée : partage en ligne, partage en présentiel ou locaux.{' '}
              <Link href="/admin/formateurs/conditions" className="font-semibold underline">Compléter les conditions</Link>
            </p>
          )}
          {depots.length === 0 ? (
            <p className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-gray-600">
              Aucune formation proposée. Partagez l’adresse studia.academy/formateurs aux formateurs : leurs dossiers arriveront ici.
            </p>
          ) : (
            <>
              <nav aria-label="Filtrer par étape" className="flex flex-wrap gap-2">
                {filtres.map((f) => (
                  <Link
                    key={f.label}
                    href={f.cle ? `/admin/formateurs/depots?statut=${f.cle}` : '/admin/formateurs/depots'}
                    aria-current={f.cle === filtre ? 'true' : undefined}
                    className={cn('rounded-full border px-3 py-1 text-sm', f.cle === filtre ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white text-gray-700 hover:border-gray-400')}
                  >
                    {f.label} <span className="tabular-nums opacity-70">{f.nombre}</span>
                  </Link>
                ))}
              </nav>
              <div className="overflow-x-auto rounded-2xl border bg-white" role="region" aria-label="Formations proposées" tabIndex={0}>
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-[#fbf8f3] text-left text-xs text-gray-600">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Formation</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Formule</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Étape</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Proposée le</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Canal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0ebe3]">
                    {lignes.map((d) => (
                      <tr key={d.id} className="align-top">
                        <th scope="row" className="max-w-md px-4 py-3 text-left font-normal">
                          <Link href={`/admin/formateurs/depots/${d.id}`} className="font-medium text-gray-900 hover:text-[#a84d16] hover:underline">{d.titre}</Link>
                          <span className="block text-xs text-gray-500">{d.nom}</span>
                        </th>
                        <td className="px-4 py-3 text-gray-700">{LIBELLES_FORMULE[d.formule].titre}</td>
                        <td className="px-4 py-3">
                          <BadgeStatutDepot statut={d.statut} />
                          {d.statut === 'etude' && d.retour_formateur && <span className="mt-1 block text-xs text-orange-900">Changement demandé</span>}
                          {d.statut === 'preparation' && d.retour_formateur && <span className="mt-1 block text-xs text-orange-900">Corrections demandées</span>}
                          {d.statut === 'entretien' && d.entretien_le && (
                            <span className="mt-1 block text-xs text-gray-600">
                              {new Date(d.entretien_le).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-gray-700">{date(d.created_at)}</td>
                        <td className="px-4 py-3 text-gray-700">{d.src ?? 'Direct'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
