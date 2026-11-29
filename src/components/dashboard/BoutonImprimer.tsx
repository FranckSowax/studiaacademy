'use client'

import { Printer } from 'lucide-react'

/** Ouvre la boîte d'impression du navigateur (impression ou PDF). */
export function BoutonImprimer({ libelle = 'Imprimer ou enregistrer en PDF' }: { libelle?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e] print:hidden"
    >
      <Printer className="h-4 w-4" />
      {libelle}
    </button>
  )
}
