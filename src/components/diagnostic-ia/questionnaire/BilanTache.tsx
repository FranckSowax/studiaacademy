import type { TacheDetaillee } from '@/lib/diagnostic-ia/bilan-detaille'
import { TITRES } from '@/lib/diagnostic-ia/bilan-messages'
import { JaugePotentiel } from './BilanBarres'

export const CARTE = 'break-inside-avoid rounded-2xl border border-[#ece4d8] bg-white p-5'
export const SURTITRE = 'text-xs font-bold uppercase tracking-wide text-[#a84d16]'
export const PASTILLE =
  'flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[#141828] text-sm font-bold text-white print:border print:border-gray-400 print:bg-white print:text-gray-900'

/**
 * Carte détaillée d'une tâche du bilan : temps, potentiel, réponses données et « Notre lecture ».
 * À placer dans une liste ordonnée.
 *
 * @example
 * <ol>{bilan.taches.map((t) => <BilanTache key={t.rang} tache={t} />)}</ol>
 */
export function BilanTache({ tache }: { tache: TacheDetaillee }) {
  return (
    <li className={CARTE}>
      <div className="flex gap-3">
        <span className={PASTILLE} aria-hidden="true">{tache.rang}</span>
        <div className="min-w-0">
          <h3 className="break-words font-heading text-lg font-extrabold leading-snug text-[#141828]">{tache.label}</h3>
          <p className="mt-1 text-sm font-semibold text-gray-900">{tache.temps}</p>
          <p className="text-sm text-gray-700">{tache.rythme}</p>
        </div>
      </div>

      <div className="mt-4">
        <JaugePotentiel valeur={tache.potentiel} texte={tache.potentielTexte} />
      </div>

      {tache.rubriques.length > 0 && (
        <dl className="mt-4 space-y-3 border-t border-[#ece4d8] pt-4">
          {tache.rubriques.map((r) => (
            <div key={r.titre}>
              <dt className={SURTITRE}>{r.titre}</dt>
              {r.elements.map((element) => (
                <dd key={element} className={`mt-1 break-words text-sm text-gray-900 ${r.citation ? 'italic' : ''}`}>{element}</dd>
              ))}
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4 rounded-xl border-l-4 border-[#e97e42] bg-[#fbf8f3] p-4 print:border print:border-gray-400 print:bg-white">
        <h4 className={SURTITRE}>{TITRES.lecture}</h4>
        <p className="mt-1 text-sm leading-relaxed text-gray-900">{tache.lecture}</p>
      </div>
    </li>
  )
}
