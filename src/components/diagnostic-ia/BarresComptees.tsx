import type { LigneComptee } from '@/lib/diagnostic-ia/synthese'

const NOMBRE = new Intl.NumberFormat('fr-FR')

/**
 * Nombre à la française. WHY: Intl sépare les milliers par une espace fine insécable (U+202F),
 * absente de la police des titres — « 1 603 » s'y lisait « 1603 ». L'espace insécable ordinaire
 * est dans toutes les polices.
 *
 * @example nombre(4320) // '4 320'
 */
export const nombre = (n: number) => NOMBRE.format(n).replace(/ /g, ' ')

interface Props {
  titre: string
  lignes: LigneComptee[]
  /** Ce que compte `valeur` : des heures par an, ou des personnes. */
  unite: 'heures' | 'personnes'
}

const LARGEUR_MIN = 2

const valeurEcrite = (valeur: number, unite: Props['unite']) =>
  unite === 'heures' ? `${nombre(valeur)} h par an` : `${nombre(valeur)} personne${valeur > 1 ? 's' : ''}`

/**
 * Liste de lignes comptées, en barres horizontales proportionnelles à la plus forte valeur.
 * WHY: chaque ligne écrit son libellé et sa valeur ; la barre n'est qu'un repère visuel, cachée
 * aux lecteurs d'écran — aucune information ne repose sur la couleur ou la longueur seules.
 *
 * @example
 * <BarresComptees titre="Ce qui coûte le plus" lignes={synthese.difficultes} unite="heures" />
 */
export function BarresComptees({ titre, lignes, unite }: Props) {
  const max = Math.max(1, ...lignes.map((l) => l.valeur))
  return (
    <section className="rounded-2xl border border-[#f0ebe3] bg-white p-4 sm:p-5">
      <h3 className="font-heading text-base font-bold text-[#141828]">{titre}</h3>
      {lignes.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Aucune réponse sur ce point.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {lignes.map((l) => (
            <li key={l.id}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words text-gray-900">{l.label}</span>{' '}
                <span className="flex-shrink-0 whitespace-nowrap font-semibold tabular-nums text-[#141828]">{valeurEcrite(l.valeur, unite)}</span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#f0ebe3]">
                <div className="h-full rounded-full bg-[#e97e42]" style={{ width: `${Math.max(LARGEUR_MIN, Math.round((100 * l.valeur) / max))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
