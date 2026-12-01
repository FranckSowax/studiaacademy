import type { DifficulteRecurrente } from '@/lib/diagnostic-ia/bilan-detaille'
import { JAUGE } from '@/lib/diagnostic-ia/bilan-messages'

const PISTE = 'overflow-hidden rounded-full bg-[#ece4d8] [print-color-adjust:exact]'
const REMPLISSAGE = 'h-full rounded-full bg-[#e97e42] [print-color-adjust:exact]'

/**
 * Jauge du potentiel d'une tâche, sur 100. La valeur est aussi écrite en toutes lettres.
 *
 * @example
 * <JaugePotentiel valeur={tache.potentiel} texte={tache.potentielTexte} />
 */
export function JaugePotentiel({ valeur, texte }: { valeur: number; texte: string }) {
  return (
    <div>
      <div role="meter" aria-label={JAUGE.libelle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={valeur} aria-valuetext={texte} className={`h-2.5 ${PISTE}`}>
        <div className={REMPLISSAGE} style={{ width: `${valeur}%` }} />
      </div>
      {/* Même texte que `aria-valuetext` : inutile de le faire lire deux fois. */}
      <p aria-hidden="true" className="mt-1.5 text-sm font-bold text-gray-900">{texte}</p>
    </div>
  )
}

/**
 * Difficultés classées par heures des tâches concernées : une barre par difficulté, rapportée au total.
 *
 * @example
 * <BarresDifficultes difficultes={bilan.recurrences.difficultes} />
 */
export function BarresDifficultes({ difficultes }: { difficultes: DifficulteRecurrente[] }) {
  return (
    <ul className="mt-3 space-y-4">
      {difficultes.map((d) => (
        <li key={d.label}>
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-semibold text-gray-900">{d.label}</span>
            <span className="flex-shrink-0 font-bold text-gray-900">{d.temps}</span>
          </p>
          <div role="meter" aria-label={d.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.part} aria-valuetext={d.barre} className={`mt-1.5 h-2 ${PISTE}`}>
            <div className={REMPLISSAGE} style={{ width: `${d.part}%` }} />
          </div>
          <p className="mt-1 text-sm text-gray-700">{d.detail}</p>
        </li>
      ))}
    </ul>
  )
}
