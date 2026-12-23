export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { FormateursOnglets } from '@/components/admin/FormateursOnglets'
import { requireAdmin } from '@/lib/auth/require-admin'
import { compterDepotsATraiter, lireDepots } from '@/lib/formateur/depots'
import { lireEssais } from '@/lib/formateur/essais'
import { etatEssai, FORMATION_ESSAI, type EtatEssai } from '@/lib/formateur/essais-regles'
import { formatPhone } from '@/lib/inbox/list'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Essais formateurs | Admin Studia' }

const ETATS: Record<EtatEssai, string> = { pret: 'Pas encore ouvert', en_cours: 'En cours', termine: 'Terminé' }
const date = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })

/** Admin — les formateurs qui ont demandé l'essai de 24 h, et ceux qui ont ensuite proposé leur formation. */
export default async function AdminEssaisPage() {
  await requireAdmin()
  const admin = createAdminClient()
  const [{ essais, erreur }, { depots }, aTraiter] = await Promise.all([lireEssais(admin), lireDepots(admin), compterDepotsATraiter(admin)])
  const parTelephone = new Map(depots.map((d) => [d.telephone, d]))
  const maintenant = new Date()

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Formateurs</h1>
        <p className="mt-1 text-sm text-muted-foreground">Les formateurs qui essaient {FORMATION_ESSAI.titre} pendant 24 h.</p>
      </div>
      <FormateursOnglets actif="essais" aTraiter={aTraiter} />
      {erreur ? (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{erreur}</p>
      ) : essais.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-gray-600">Aucun essai demandé. Partagez l’adresse studia.academy/formateurs#essai.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-white" role="region" aria-label="Essais" tabIndex={0}>
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-[#fbf8f3] text-left text-xs text-gray-600">
              <tr>
                {['Formateur', 'WhatsApp', 'Demandé le', 'Essai', 'Canal', 'Sa formation'].map((t) => (
                  <th key={t} scope="col" className="px-4 py-2.5 font-semibold">{t}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ebe3] text-gray-700">
              {essais.map((e) => {
                const depot = parTelephone.get(e.telephone)
                return (
                  <tr key={e.id}>
                    <th scope="row" className="px-4 py-3 text-left font-medium text-gray-900">{e.nom}</th>
                    <td className="whitespace-nowrap px-4 py-3">{formatPhone(e.telephone)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{date(e.created_at)}</td>
                    <td className="px-4 py-3">{ETATS[etatEssai(e, maintenant)]}</td>
                    <td className="px-4 py-3">{e.src ?? 'Direct'}</td>
                    <td className="px-4 py-3">
                      {depot ? <Link href={`/admin/formateurs/depots/${depot.id}`} className="text-[#a84d16] hover:underline">{depot.titre}</Link> : 'Pas encore proposée'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
