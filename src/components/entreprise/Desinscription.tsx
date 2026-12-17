'use client'

import { useState, useTransition } from 'react'
import { seDesinscrire } from '@/lib/entreprise/relance-public-actions'

/** Confirmation en un bouton : un lien ouvert par une messagerie ne désinscrit personne. */
export function Desinscription({ jeton, dejaFait }: { jeton: string; dejaFait: boolean }) {
  const [etat, setEtat] = useState<'attente' | 'fait' | string>(dejaFait ? 'fait' : 'attente')
  const [enCours, demarrer] = useTransition()
  if (etat === 'fait') return <p role="status" className="text-sm text-green-800">C’est fait : vous ne recevrez plus ces messages. Vos ressources restent accessibles.</p>
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const r = await seDesinscrire(jeton)
            setEtat(r.ok ? 'fait' : r.error)
          })
        }
        className="min-h-[44px] rounded-lg bg-gray-900 px-5 font-semibold text-white disabled:opacity-50"
      >
        Ne plus recevoir ces messages
      </button>
      {etat !== 'attente' && <p role="status" className="text-sm text-red-700">{etat}</p>}
    </div>
  )
}
