'use client'

/** Contour de focus commun à toutes les commandes du questionnaire. */
export const ANNEAU =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141828]'
export const LEGENDE = 'text-base font-bold text-gray-900'
/** Champ de saisie : 16 px pour éviter le zoom automatique des téléphones. */
export const CHAMP = `mt-2 block w-full rounded-xl border border-[#8a8172] bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 ${ANNEAU}`
export const BOUTON_PRINCIPAL = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e97e42] px-5 text-base font-bold text-white hover:bg-[#d56f37] disabled:cursor-not-allowed disabled:bg-[#e6ddd0] disabled:text-gray-500 ${ANNEAU}`
export const BOUTON_SECONDAIRE = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#141828] bg-white px-5 text-base font-bold text-[#141828] hover:bg-[#f3ede3] ${ANNEAU}`

interface Option<T> {
  id: T
  label: string
}

interface Commun<T> {
  legende: string
  options: readonly Option<T>[]
}

interface ChoixSimple<T> extends Commun<T> {
  multiple?: false
  valeur: T | null
  onChange: (valeur: T) => void
}

interface ChoixMultiple<T> extends Commun<T> {
  multiple: true
  valeur: readonly T[]
  /** Nombre maximal de réponses : un clic au-delà est ignoré. */
  max?: number
  onChange: (valeur: T[]) => void
}

/**
 * Question à choix, simple ou multiple, sous forme de pastilles.
 *
 * @example
 * <Choix legende="À quelle fréquence ?" options={FREQUENCES} valeur={tache.freq} onChange={(freq) => maj({ freq })} />
 * <Choix multiple max={2} legende="Vos priorités" options={SOUHAITS} valeur={tache.wish} onChange={(wish) => maj({ wish })} />
 */
export function Choix<T extends string | number>(props: ChoixSimple<T> | ChoixMultiple<T>) {
  const max = props.multiple ? props.max : undefined
  const choisi = (id: T) => (props.multiple ? props.valeur.includes(id) : props.valeur === id)

  const basculer = (id: T) => {
    if (!props.multiple) return props.onChange(id)
    if (props.valeur.includes(id)) return props.onChange(props.valeur.filter((v) => v !== id))
    if (max === undefined || props.valeur.length < max) props.onChange([...props.valeur, id])
  }

  return (
    <fieldset className="min-w-0">
      <legend className={LEGENDE}>{props.legende}</legend>
      {props.multiple && (
        <p className="mt-1 text-sm text-gray-600">{max === undefined ? 'Plusieurs réponses possibles' : `${max} maximum`}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {props.options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={choisi(o.id)}
            onClick={() => basculer(o.id)}
            className={`min-h-11 rounded-2xl border px-4 py-2.5 text-left text-sm font-medium ${ANNEAU} ${
              choisi(o.id) ? 'border-gray-900 bg-gray-900 text-white' : 'border-[#ece4d8] bg-white text-gray-900'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
