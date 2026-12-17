'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Une demande prête à l'emploi, avec son bouton de copie. */
export function CopierDemande({ texte }: { texte: string }) {
  const [copie, setCopie] = useState(false)
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texte)
      setCopie(true)
      setTimeout(() => setCopie(false), 2000)
    } catch {
      // Presse-papiers refusé (navigateur ancien) : le texte reste sélectionnable.
    }
  }
  return (
    <div className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="min-w-0 flex-1 select-all whitespace-pre-wrap text-[15px] text-gray-800">{texte}</p>
      <button
        type="button"
        onClick={copier}
        className="inline-flex min-h-[44px] flex-shrink-0 items-center gap-1.5 rounded-lg bg-[#e97e42] px-3 text-sm font-semibold text-white hover:opacity-90"
      >
        {copie ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        <span aria-live="polite">{copie ? 'Copié' : 'Copier'}</span>
      </button>
    </div>
  )
}
