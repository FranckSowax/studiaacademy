'use client'

import * as Menu from '@radix-ui/react-dropdown-menu'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'

export interface OptionFiltre<V extends string> {
  valeur: V
  libelle: string
  compte: number
}

/** Valeur interne de « tout » : le menu ne manipule que des chaînes. */
const TOUT = '__tout__'

/**
 * Filtre compact pour mobile : un bouton qui montre le choix en cours et ouvre la liste
 * juste en dessous. `null` = pas de filtre.
 */
export function FiltreDeroulant<V extends string>({
  nom,
  libelleTout,
  libelleToutCourt,
  compteTout,
  icone: Icone,
  options,
  valeur,
  onChange,
  cote,
}: {
  /** Nom du filtre, au-dessus du choix en cours. */
  nom: string
  libelleTout: string
  /** Même chose en un mot, pour tenir dans le bouton. */
  libelleToutCourt: string
  compteTout: number
  icone: LucideIcon
  options: OptionFiltre<V>[]
  valeur: V | null
  onChange: (v: V | null) => void
  /** Bord du bouton sur lequel la liste s'aligne. */
  cote: 'start' | 'end'
}) {
  const choix = options.find((o) => o.valeur === valeur)
  const lignes = [{ valeur: TOUT, libelle: libelleTout, compte: compteTout }, ...options]
  return (
    // WHY: modal={false} laisse la page défiler et garde la barre collante en place menu ouvert.
    <Menu.Root modal={false}>
      <Menu.Trigger
        className={`group flex h-12 min-w-0 flex-1 touch-manipulation items-center gap-2 rounded-xl border bg-white px-3 text-left outline-none transition-colors focus-visible:ring-4 focus-visible:ring-[#e97e42]/25 data-[state=open]:border-[#e97e42] data-[state=open]:ring-4 data-[state=open]:ring-[#e97e42]/15 ${
          choix ? 'border-[#e97e42]' : 'border-[#e5dccf]'
        }`}
      >
        <Icone className={`h-4 w-4 shrink-0 ${choix ? 'text-[#e97e42]' : 'text-gray-400'}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] leading-tight text-gray-500">{nom}</span>
          <span className="block truncate text-sm font-semibold leading-tight text-gray-900">{choix?.libelle ?? libelleToutCourt}</span>
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={cote}
          sideOffset={8}
          collisionPadding={16}
          className="z-40 max-h-(--radix-dropdown-menu-content-available-height) w-64 origin-(--radix-dropdown-menu-content-transform-origin) overflow-y-auto rounded-2xl border border-[#ece4d8] bg-white p-1.5 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 motion-reduce:animate-none"
        >
          <Menu.RadioGroup value={valeur ?? TOUT} onValueChange={(v) => onChange(v === TOUT ? null : (v as V))}>
            {lignes.map((o) => (
              <Menu.RadioItem
                key={o.valeur}
                value={o.valeur}
                className="flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-xl px-3 text-sm font-semibold text-gray-900 outline-none data-[highlighted]:bg-orange-50 data-[state=checked]:text-[#a84d16]"
              >
                <span className="min-w-0 flex-1">{o.libelle}</span>
                <span className="text-xs font-medium tabular-nums text-gray-500">{o.compte}</span>
                <span className="h-4 w-4 shrink-0">
                  <Menu.ItemIndicator>
                    <Check className="h-4 w-4 text-[#e97e42]" aria-hidden />
                  </Menu.ItemIndicator>
                </span>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
