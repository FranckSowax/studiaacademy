'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { marquerCourrierDepose } from '@/lib/prospection/admin-actions'

/** Bouton « Marquer déposé » d'un courrier papier : note le dépôt au suivi de l'entreprise et le retire de la liste. */
export function CourrierDepose({ companyId, entreprise }: { companyId: string; entreprise: string }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState(false)
  const marquer = () =>
    demarrer(async () => {
      const r = await marquerCourrierDepose(companyId).catch(() => ({ ok: false as const }))
      setErreur(!r.ok)
      if (r.ok) router.refresh()
    })
  return (
    <button
      type="button"
      onClick={marquer}
      disabled={enCours}
      aria-label={`Marquer le courrier de ${entreprise} comme déposé`}
      className={`inline-flex h-9 flex-shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold disabled:opacity-60 ${erreur ? 'border-red-200 text-red-700' : 'border-[#e2e8f0] text-[#52514e] hover:border-[#e97e42] hover:text-[#a84d16]'}`}
    >
      {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
      <span aria-live="polite">{erreur ? 'Réessayer' : 'Marquer déposé'}</span>
    </button>
  )
}
