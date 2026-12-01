import { CalendarCheck, Clock, Wallet } from 'lucide-react'
import { jourCourt } from '@/lib/studia-live/suivi-regles'
import { formatFcfa, type LigneRemuneration, type TotauxRemuneration } from '@/lib/formateur/remuneration-regles'
import { BadgeStatutRemuneration } from './BadgeStatutRemuneration'

/**
 * Les trois montants du formateur : à payer, payé cette année, payé au total.
 *
 * @example
 * <TuilesRemuneration totaux={totauxRemuneration(lignes, aujourdhuiLibreville())} />
 */
export function TuilesRemuneration({ totaux }: { totaux: TotauxRemuneration }) {
  const tuiles = [
    { libelle: 'À payer', valeur: totaux.aPayer, icone: Clock, couleur: '#e97e42' },
    { libelle: 'Payé cette année', valeur: totaux.payeAnnee, icone: CalendarCheck, couleur: '#16a34a' },
    { libelle: 'Payé au total', valeur: totaux.payeTotal, icone: Wallet, couleur: '#2563eb' },
  ]
  return (
    <section aria-label="Montants" className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      {tuiles.map((t) => (
        <div key={t.libelle} className="flex items-center gap-3 rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-4 sm:block">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:mb-2" style={{ backgroundColor: `${t.couleur}1a` }}>
            <t.icone className="h-5 w-5" style={{ color: t.couleur }} aria-hidden />
          </div>
          <div>
            <p className="text-xl font-bold tabular-nums text-gray-900 sm:text-2xl">{formatFcfa(t.valeur)}</p>
            <p className="text-sm font-medium text-gray-700">{t.libelle}</p>
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * Lignes du formateur, en lecture seule. Le tableau défile horizontalement sur
 * un petit écran plutôt que de déborder de la page.
 *
 * @example
 * <TableauRemunerationsFormateur lignes={remunerationsDuFormateur(lignes)} />
 */
export function TableauRemunerationsFormateur({ lignes }: { lignes: LigneRemuneration[] }) {
  if (lignes.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-[#f0ebe3] p-6 text-center text-sm text-gray-500">
        Vos rémunérations apparaîtront ici dès que l’administration les aura enregistrées.
      </p>
    )
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#f0ebe3] bg-white" role="region" aria-label="Vos rémunérations" tabIndex={0}>
      {/* WHY: sur mobile, la date passe sous le libellé pour que le montant et le statut restent visibles sans défiler. */}
      <table className="w-full min-w-[340px] text-sm sm:min-w-[560px]">
        <caption className="sr-only">Vos rémunérations, les plus récentes d’abord</caption>
        <thead className="bg-[#fbf8f3] text-left text-xs uppercase tracking-wide text-gray-500">
          <tr>
            <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">Date</th>
            <th scope="col" className="px-3 py-2.5 font-semibold sm:px-4">Libellé</th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold sm:px-4">Montant</th>
            <th scope="col" className="px-3 py-2.5 font-semibold sm:px-4">Statut</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0ebe3]">
          {lignes.map((l) => (
            <tr key={l.id} className="align-top">
              <td className="hidden whitespace-nowrap px-4 py-3 text-gray-600 sm:table-cell">{jourCourt(l.datePrestation)}</td>
              <th scope="row" className="px-3 py-3 text-left font-medium text-gray-900 sm:px-4">
                {l.libelle}
                <span className="block text-xs font-normal text-gray-500 sm:hidden">{jourCourt(l.datePrestation)}</span>
              </th>
              <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-gray-900 sm:px-4">{formatFcfa(l.montant)}</td>
              <td className="px-3 py-3 sm:px-4">
                <BadgeStatutRemuneration statut={l.statut} />
                {l.statut === 'paye' && (
                  <span className="mt-1 block text-xs text-gray-500">
                    <span className="block whitespace-nowrap">le {jourCourt(l.payeLe)}</span>
                    {l.referencePaiement && <span className="block break-words">réf. {l.referencePaiement}</span>}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
