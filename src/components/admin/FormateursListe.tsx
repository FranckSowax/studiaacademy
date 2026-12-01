import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'

export interface LigneFormateurAdmin {
  id: string
  nom: string
  actif: boolean
  compte: boolean
  animees: number
  aPayer: number
  nonLus: number
}

/**
 * Fiches au rôle « formateur » (actives d'abord) avec leurs sessions animées,
 * le montant à payer et les messages non lus. Chaque nom mène à la fiche.
 *
 * @example
 * <FormateursListe formateurs={lignes} />
 */
export function FormateursListe({ formateurs }: { formateurs: LigneFormateurAdmin[] }) {
  if (formateurs.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed bg-white p-6 text-center text-sm text-gray-500">
        Aucun formateur. Donnez le rôle « Formateur » à une fiche dans Collaborateurs.
      </p>
    )
  }
  return (
    <div className="overflow-x-auto rounded-2xl border bg-white" role="region" aria-label="Formateurs" tabIndex={0}>
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">Formateurs, actifs d’abord</caption>
        <thead className="bg-[#fbf8f3] text-left text-xs uppercase tracking-wide text-gray-500">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Formateur</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Compte</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Sessions animées</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">À payer</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Messages non lus</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0ebe3]">
          {formateurs.map((f) => (
            <tr key={f.id} className={cn(!f.actif && 'text-gray-400')}>
              <th scope="row" className="px-4 py-3 text-left font-medium">
                <Link href={`/admin/formateurs/${f.id}`} className="inline-flex items-center gap-1 text-gray-900 hover:text-[#a84d16] hover:underline">
                  {f.nom}
                  <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
                </Link>
                {!f.actif && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Inactif</span>}
              </th>
              <td className="px-4 py-3">{f.compte ? 'Relié' : <span className="text-amber-700">Sans compte</span>}</td>
              <td className="px-4 py-3 text-right tabular-nums">{f.animees}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{f.aPayer > 0 ? formatFcfa(f.aPayer) : '—'}</td>
              <td className="px-4 py-3 text-right">
                {f.nonLus > 0 ? (
                  <span className="rounded-full bg-[#e97e42] px-2 py-0.5 text-xs font-semibold text-white">{f.nonLus}</span>
                ) : (
                  <span className="text-gray-400">0</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
