'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle, Clock, Loader2, Smartphone } from 'lucide-react'
import { guessMethod, toLocalMsisdn, type MobileMoneyMethod } from '@/lib/ebilling/rules'

const POLL_INTERVAL_MS = 5_000
const POLL_DURATION_MS = 120_000

type Phase = 'saisie' | 'envoi' | 'attente' | 'paye' | 'tardif'

const OPERATORS: { id: MobileMoneyMethod; label: string; color: string }[] = [
  { id: 'airtel_money', label: 'Airtel Money', color: 'text-red-500' },
  { id: 'moov_money', label: 'Moov Money', color: 'text-blue-600' },
]

interface Props {
  code: string
  /** Montant affiché, déjà formaté (le serveur recalcule le montant réel). */
  montantLabel: string
}

/** Paiement Mobile Money d'une inscription : push USSD puis attente de confirmation. */
export function PayerMobileMoney({ code, montantLabel }: Props) {
  const [phase, setPhase] = useState<Phase>('saisie')
  const [telephone, setTelephone] = useState('')
  const [operateur, setOperateur] = useState<MobileMoneyMethod>('airtel_money')
  const [operateurChoisi, setOperateurChoisi] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paiementId, setPaiementId] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Polling de NOTRE serveur : 5 s pendant 2 min, puis « en attente », jamais « échec ».
  useEffect(() => {
    if (phase !== 'attente' || !paiementId) return
    const startedAt = Date.now()
    let cancelled = false

    const tick = async () => {
      if (cancelled) return
      try {
        const response = await fetch(`/api/formations-ia/paiement/${paiementId}`, { cache: 'no-store' })
        const data = (await response.json().catch(() => null)) as { statut?: string } | null
        if (cancelled) return
        if (data?.statut === 'paye') return setPhase('paye')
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

  const onTelephone = (value: string) => {
    setTelephone(value)
    const local = toLocalMsisdn(value)
    const guessed = local ? guessMethod(local) : null
    if (guessed && !operateurChoisi) setOperateur(guessed)
  }

  const payer = async () => {
    setError(null)
    if (!toLocalMsisdn(telephone)) {
      setError('Saisissez un numéro Mobile Money valide, par exemple 077 12 34 56.')
      return
    }
    setPhase('envoi')
    try {
      const response = await fetch('/api/formations-ia/paiement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, telephone, operateur }),
      })
      const data = (await response.json().catch(() => null)) as
        | { paiementId?: string; statut?: string; error?: string }
        | null
      if (!response.ok || !data?.paiementId) {
        setError(data?.error ?? 'Le paiement en ligne est momentanément indisponible.')
        setPhase('saisie')
        return
      }
      setPaiementId(data.paiementId)
      setPhase(data.statut === 'paye' ? 'paye' : 'attente')
    } catch {
      setError('Connexion interrompue. Vérifiez votre réseau puis réessayez.')
      setPhase('saisie')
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

  const busy = phase === 'envoi' || phase === 'attente'

  return (
    <div className="mt-6 rounded-2xl bg-white p-6 shadow-[0_10px_30px_rgba(20,24,40,0.10)]">
      <h2 className="flex items-center gap-2 font-heading text-sm font-extrabold uppercase tracking-wide text-[#4a5068]">
        <Smartphone className="h-4 w-4 text-[#f5b301]" />
        Payer maintenant — {montantLabel}
      </h2>

      {phase === 'attente' && (
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-[#f7f8fc] p-4" role="status">
          <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-[#141828]" />
          <p className="text-sm text-[#4a5068]">
            Une demande de paiement vient d&apos;être envoyée sur votre téléphone.{' '}
            <b className="text-[#141828]">Validez-la avec votre code secret Mobile Money.</b>
          </p>
        </div>
      )}

      {phase === 'tardif' && (
        <div className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-4" role="status">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <p className="text-sm text-[#4a5068]">
            <b className="text-[#141828]">Paiement en attente de confirmation.</b> Si vous avez validé sur
            votre téléphone, votre dossier sera mis à jour automatiquement. Sinon, vous pouvez renvoyer la
            demande.
          </p>
        </div>
      )}

      {phase !== 'attente' && (
        <div className="mt-4 space-y-4">
          <fieldset disabled={busy}>
            <legend className="text-xs font-bold uppercase text-[#4a5068]">Opérateur</legend>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {OPERATORS.map((op) => (
                <label
                  key={op.id}
                  className={`cursor-pointer rounded-xl border-2 p-3 text-center text-sm font-bold focus-within:ring-2 focus-within:ring-[#141828] ${
                    operateur === op.id ? 'border-[#141828]' : 'border-[#e8eaf3]'
                  }`}
                >
                  <input
                    type="radio"
                    name="operateur"
                    value={op.id}
                    checked={operateur === op.id}
                    onChange={() => {
                      setOperateur(op.id)
                      setOperateurChoisi(true)
                    }}
                    className="sr-only"
                  />
                  <span className={op.color}>{op.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="pmm-telephone" className="text-xs font-bold uppercase text-[#4a5068]">
              Numéro Mobile Money
            </label>
            <input
              id="pmm-telephone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="077 12 34 56"
              value={telephone}
              disabled={busy}
              onChange={(e) => onTelephone(e.target.value)}
              className="mt-2 w-full rounded-xl border border-[#e8eaf3] px-4 py-3 font-mono text-base text-[#141828] outline-none focus:border-[#141828]"
            />
          </div>

          {error && (
            <p className="text-sm font-semibold text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={payer}
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f5b301] px-6 py-3.5 text-sm font-bold text-[#141828] disabled:opacity-60"
          >
            {phase === 'envoi' && <Loader2 className="h-4 w-4 animate-spin" />}
            {phase === 'tardif' ? 'Renvoyer la demande' : `Payer ${montantLabel}`}
          </button>
        </div>
      )}
    </div>
  )
}
