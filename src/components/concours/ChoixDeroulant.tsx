'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface OptionDeroulante<V extends string> {
  valeur: V
  titre: string
  detail?: string
  prix?: string | null
  badge?: string | null
}

/**
 * Menu déroulant riche (titre, détail, prix, badge) pour le formulaire concours.
 * Clavier : Entrée/Espace/flèche bas ouvrent, flèches haut/bas déplacent, Entrée choisit, Échap ferme.
 */
export function ChoixDeroulant<V extends string>({
  label,
  options,
  valeur,
  onChange,
}: {
  label: string
  options: OptionDeroulante<V>[]
  valeur: V
  onChange: (v: V) => void
}) {
  const [ouvert, setOuvert] = useState(false)
  const [actif, setActif] = useState(0)
  const racine = useRef<HTMLDivElement>(null)
  const id = useId()
  const choisie = options.find((o) => o.valeur === valeur) ?? options[0]

  useEffect(() => {
    if (!ouvert) return
    const fermer = (e: MouseEvent) => {
      if (!racine.current?.contains(e.target as Node)) setOuvert(false)
    }
    document.addEventListener('mousedown', fermer)
    return () => document.removeEventListener('mousedown', fermer)
  }, [ouvert])

  const ouvrir = () => {
    setActif(
      Math.max(
        0,
        options.findIndex((o) => o.valeur === valeur),
      ),
    )
    setOuvert(true)
  }
  const choisir = (v: V) => {
    onChange(v)
    setOuvert(false)
  }

  function clavier(e: React.KeyboardEvent) {
    if (!ouvert) {
      if (['Enter', ' ', 'ArrowDown'].includes(e.key)) {
        e.preventDefault()
        ouvrir()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setOuvert(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActif((i) => Math.min(options.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActif((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      choisir(options[actif].valeur)
    }
  }

  return (
    <div ref={racine} className="relative">
      <p id={`${id}-label`} className="mb-2 text-sm font-semibold text-gray-900">
        {label}
      </p>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        aria-labelledby={`${id}-label`}
        aria-controls={`${id}-liste`}
        onClick={() => (ouvert ? setOuvert(false) : ouvrir())}
        onKeyDown={clavier}
        className={`flex w-full items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left shadow-sm transition-colors ${
          ouvert ? 'border-[#e97e42] ring-4 ring-[#e97e42]/15' : 'border-[#e5dccf] hover:border-[#e97e42]/60'
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-semibold text-gray-900">
            {choisie.titre}
            {choisie.badge && (
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-[#a84d16]">{choisie.badge}</span>
            )}
          </span>
          {choisie.detail && <span className="block truncate text-xs text-gray-500">{choisie.detail}</span>}
        </span>
        {choisie.prix && <span className="text-sm font-bold text-gray-900">{choisie.prix}</span>}
        <ChevronDown className={`h-4 w-4 flex-shrink-0 text-gray-500 transition-transform ${ouvert ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {ouvert && (
        <ul
          id={`${id}-liste`}
          role="listbox"
          aria-labelledby={`${id}-label`}
          className="absolute z-30 mt-2 w-full overflow-hidden rounded-2xl border border-[#ece4d8] bg-white p-1.5 shadow-xl"
        >
          {options.map((o, i) => {
            const selectionnee = o.valeur === valeur
            return (
              <li
                key={o.valeur}
                role="option"
                aria-selected={selectionnee}
                onMouseEnter={() => setActif(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choisir(o.valeur)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 ${i === actif ? 'bg-orange-50' : ''}`}
              >
                <span className="min-w-0 flex-1">
                  <span className={`flex items-center gap-2 text-sm font-semibold ${selectionnee ? 'text-[#a84d16]' : 'text-gray-900'}`}>
                    {o.titre}
                    {o.badge && (
                      <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-[#a84d16]">{o.badge}</span>
                    )}
                  </span>
                  {o.detail && <span className="block text-xs text-gray-500">{o.detail}</span>}
                </span>
                {o.prix && <span className="text-sm font-semibold text-gray-800">{o.prix}</span>}
                <Check className={`h-4 w-4 flex-shrink-0 ${selectionnee ? 'text-[#e97e42]' : 'invisible'}`} aria-hidden />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
