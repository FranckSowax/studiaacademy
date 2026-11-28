'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle, Clock, Loader2 } from 'lucide-react'

const POLL_INTERVAL_MS = 5_000
const POLL_DURATION_MS = 120_000

type Phase = 'attente' | 'paye' | 'tardif'

/**
 * Attente de la confirmation d'un paiement Mobile Money : interroge notre
 * serveur toutes les 5 s pendant 2 min. Au-delà, affiche « en attente »,
 * jamais « échec » — le paiement peut encore arriver.
 *
 * @example
 * <AttentePaiementMobile paiementId={id} messagePaye="Votre accès est ouvert." onPaid={() => router.refresh()} onRetry={() => setPaiementId(null)} />
 */
export function AttentePaiementMobile({
  paiementId,
  messagePaye,
  onPaid,
  onRetry,
}: {
  paiementId: string
  /** Phrase affichée une fois le paiement reçu. */
  messagePaye: string
  onPaid?: () => void
  /** Retour au formulaire pour renvoyer la demande. */
  onRetry?: () => void
}) {
  const [phase, setPhase] = useState<Phase>('attente')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onPaidRef = useRef(onPaid)
  useEffect(() => {
    onPaidRef.current = onPaid
  }, [onPaid])

  useEffect(() => {
    if (phase !== 'attente') return
    const startedAt = Date.now()
    let cancelled = false

    const tick = async () => {
      if (cancelled) return
      try {
        const response = await fetch(`/api/paiements/${paiementId}`, { cache: 'no-store' })
        const data = (await response.json().catch(() => null)) as { statut?: string } | null
        if (cancelled) return
        if (data?.statut === 'paye') {
          setPhase('paye')
          onPaidRef.current?.()
          return
        }
      } catch {
        // Réseau instable : on réessaie au prochain passage.
      }
      if (Date.now() - startedAt >= POLL_DURATION_MS) return setPhase('tardif')
      timer.current = setTimeout(tick, POLL_INTERVAL_MS)
    }
    timer.current = setTimeout(tick, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      if (timer.current) clearTimeout(timer.current)
    }
  }, [phase, paiementId])

  if (phase === 'paye') {
    return (
      <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-center">
        <CheckCircle className="mx-auto mb-2 h-6 w-6 text-green-600" />
        <p className="text-sm font-semibold text-green-800">Paiement reçu</p>
        <p className="mt-1 text-xs text-green-700">{messagePaye}</p>
      </div>
    )
  }

  if (phase === 'tardif') {
    return (
      <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
        <Clock className="mx-auto mb-2 h-6 w-6 text-amber-500" />
        <p className="text-sm font-semibold text-amber-800">Paiement en attente de confirmation</p>
        <p className="mt-1 text-xs text-amber-700">
          Si vous avez validé sur votre téléphone, tout se met à jour automatiquement et vous recevez un message
          WhatsApp. Sinon, vous pouvez renvoyer la demande.
        </p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="mt-3 text-xs font-semibold text-amber-900 underline">
            Renvoyer la demande
          </button>
        )}
      </div>
    )
  }

  return (
    <div role="status" className="rounded-xl border border-[#f0ebe3] bg-[#fbf8f3] p-4 text-center">
      <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-[#e97e42]" />
      <p className="text-sm font-semibold text-gray-900">Validez le paiement sur votre téléphone</p>
      <p className="mt-1 text-xs text-gray-600">
        Une demande vient d’y être envoyée. Saisissez votre code secret Mobile Money pour confirmer.
      </p>
    </div>
  )
}
