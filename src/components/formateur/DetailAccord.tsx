import { GARANTIE_DROITS, partFormateur, type Accord } from '@/lib/formateur/depots-regles'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'

type AccordLu = { [K in keyof Accord]: Accord[K] | null }

const LOCAUX = {
  inclus: 'Compris dans le partage des ventes',
  sans_objet: 'Pas de cours en présentiel prévu',
} as const

/** Termes du protocole d'accord : droits du formateur, prix, part, locaux, précisions. */
export function DetailAccord({ accord }: { accord: AccordLu }) {
  const { prix_vente_fcfa: prix, part_en_ligne_pct: enLigne, part_presentiel_pct: presentiel, locaux_mode: locaux } = accord
  if (prix === null || (enLigne === null && presentiel === null) || locaux === null) return null
  const lignes = [
    { titre: 'Prix de vente', texte: formatFcfa(prix) },
    ...(enLigne === null ? [] : [{ titre: 'Part du formateur, vente en ligne', texte: `${enLigne} %, soit ${formatFcfa(partFormateur(prix, enLigne))} par vente` }]),
    // WHY: une date en salle a son propre prix ; un montant ici pourrait être faux.
    ...(presentiel === null ? [] : [{ titre: 'Part du formateur, place en présentiel', texte: `${presentiel} % du prix payé` }]),
    { titre: 'Locaux de Studia', texte: locaux === 'payant' ? `${formatFcfa(accord.locaux_tarif_fcfa ?? 0)}` : LOCAUX[locaux] },
  ]
  return (
    <>
      <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">{GARANTIE_DROITS}</p>
      <dl className="mt-4 divide-y divide-[#f0ebe3] text-sm">
        {lignes.map((l) => (
          <div key={l.titre} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
            <dt className="text-gray-600">{l.titre}</dt>
            <dd className="font-semibold text-gray-900">{l.texte}</dd>
          </div>
        ))}
      </dl>
      {accord.accord_precisions && <p className="mt-3 whitespace-pre-line text-sm text-gray-700">{accord.accord_precisions}</p>}
    </>
  )
}
