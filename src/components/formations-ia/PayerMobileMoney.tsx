'use client'

import { useState } from 'react'
import { CheckCircle, Loader2, Smartphone } from 'lucide-react'

type Phase = 'pret' | 'envoi' | 'paye'

interface Props {
  code: string
  /** Montant affiché, déjà formaté (le serveur recalcule le montant réel). */
  montantLabel: string
}

/**
 * Paiement Mobile Money d'une inscription Formations IA : le serveur prépare
 * la facture puis la personne est envoyée sur la page de paiement.
 */
export function PayerMobileMoney({ code, montantLabel }: Props) {
  const [phase, setPhase] = useState<Phase>('pret')
  const [error, setError] = useState<string | null>(null)

  const payer = async () => {
    setError(null)
    setPhase('envoi')
    try {
      const response = await fetch('/api/formations-ia/paiement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      const data = (await response.json().catch(() => null)) as
        | { redirection?: string; paye?: boolean; error?: string }
        | null
      if (response.ok && data?.paye) return setPhase('paye')
      if (response.ok && data?.redirection) {
        // On reste en « envoi » : la page change.
        window.location.assign(data.redirection)
        return
      }
      setError(data?.error ?? 'Le paiement en ligne est momentanément indisponible.')
      setPhase('pret')
    } catch {
      setError('Connexion interrompue. Vérifiez votre réseau puis réessayez.')
      setPhase('pret')
    }
  }

  if (phase === 'paye') {
    return (
      <div className="mt-6 rounded-2xl bg-green-50 p-6 text-center" role="status">
        <CheckCircle className="mx-auto h-8 w-8 text-green-600" />
        <p className="mt-2 font-heading text-lg font-extrabold text-[#141828]">Paiement reçu</p>
        <p className="mt-1 text-sm text-[#4a5068]">
          Votre place est confirmée. Conservez votre référence <b className="text-[#141828]">{code}</b>.
        </p>
      </div>
    )
  }

  return (
    <div className="mt-6 rounded-2xl bg-white p-6 shadow-[0_10px_30px_rgba(20,24,40,0.10)]">
      <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold uppercase tracking-wide text-[#4a5068]">
        <Smartphone className="h-4 w-4 text-[#f5b301]" />
        Payer maintenant — {montantLabel}
      </h2>
      <p className="mt-3 text-sm text-[#4a5068]">
        Vous êtes redirigé vers la page de paiement sécurisée pour régler avec{' '}
        <b className="text-[#141828]">Airtel Money ou Moov Money</b>. Votre place est confirmée dès le paiement validé.
      </p>

      {error && (
        <p className="mt-3 text-sm font-semibold text-red-600" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={payer}
        disabled={phase === 'envoi'}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#f5b301] px-6 py-3.5 text-sm font-bold text-[#141828] disabled:opacity-60"
      >
        {phase === 'envoi' && <Loader2 className="h-4 w-4 animate-spin" />}
        Payer {montantLabel}
      </button>
    </div>
  )
}
