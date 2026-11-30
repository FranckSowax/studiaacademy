'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle, Clock, Loader2, XCircle } from 'lucide-react'

const POLL_INTERVAL_MS = 3_000
const POLL_DURATION_MS = 5 * 60_000

type Phase = 'verification' | 'success' | 'failed' | 'a_verifier' | 'tardif' | 'introuvable'

const CARTE = 'w-full max-w-sm rounded-2xl border bg-white p-6 text-center shadow-sm'
const BOUTON =
  'mt-5 inline-flex w-full items-center justify-center rounded-xl bg-[#e97e42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d56f37]'

/**
 * Page de retour après le paiement : interroge notre serveur toutes les 3 s
 * pendant 5 min. Au-delà, affiche « en cours de confirmation », jamais
 * « échec » — le paiement peut encore être confirmé par la tâche de fond.
 *
 * @example
 * <VerificationPaiement reference="STUD_1764410000000_A1B2C3D4E5F6" />
 */
export function VerificationPaiement({ reference }: { reference: string | null }) {
  const [phase, setPhase] = useState<Phase>(reference ? 'verification' : 'introuvable')
  const [retour, setRetour] = useState('/formations')
  const [cadeau, setCadeau] = useState(false)

  useEffect(() => {
    if (!reference) return
    // La référence n'a pas à rester dans la barre d'adresse ni dans l'historique.
    window.history.replaceState({}, '', window.location.pathname)

    const debut = Date.now()
    let annule = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const tick = async () => {
      if (annule) return
      try {
        const response = await fetch(`/api/paiements/${encodeURIComponent(reference)}`, { cache: 'no-store' })
        if (annule) return
        if (response.status === 404) return setPhase('introuvable')
        const data = (await response.json().catch(() => null)) as { status?: string; retour?: string; cadeau?: boolean } | null
        if (annule) return
        if (typeof data?.retour === 'string' && data.retour.startsWith('/')) setRetour(data.retour)
        if (data?.cadeau === true) setCadeau(true)
        if (data?.status === 'success' || data?.status === 'failed' || data?.status === 'a_verifier') {
          return setPhase(data.status)
        }
      } catch {
        // Réseau instable : on réessaie au prochain passage.
      }
      if (Date.now() - debut >= POLL_DURATION_MS) return setPhase('tardif')
      timer = setTimeout(tick, POLL_INTERVAL_MS)
    }
    void tick()
    return () => {
      annule = true
      if (timer) clearTimeout(timer)
    }
  }, [reference])

  if (phase === 'success') {
    return (
      <div role="status" className={`${CARTE} border-green-200`}>
        <CheckCircle className="mx-auto mb-3 h-8 w-8 text-green-600" />
        <p className="text-base font-semibold text-green-800">Paiement confirmé</p>
        <p className="mt-1 text-sm text-gray-600">
          {cadeau
            ? 'Merci ! Vos cadeaux sont en route : chaque bénéficiaire reçoit son lien par e-mail et WhatsApp.'
            : 'Merci ! Votre inscription est validée.'}
        </p>
        <Link href={retour} className={BOUTON}>
          {cadeau ? 'Retour à la formation' : 'Continuer'}
        </Link>
      </div>
    )
  }

  if (phase === 'failed') {
    return (
      <div role="status" className={`${CARTE} border-red-200`}>
        <XCircle className="mx-auto mb-3 h-8 w-8 text-red-500" />
        <p className="text-base font-semibold text-red-700">Le paiement n’a pas abouti</p>
        <p className="mt-1 text-sm text-gray-600">Vous pouvez relancer le paiement quand vous voulez.</p>
        <Link href={retour} className={BOUTON}>
          Réessayer
        </Link>
      </div>
    )
  }

  if (phase === 'a_verifier') {
    return (
      <div role="status" className={`${CARTE} border-amber-200`}>
        <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-amber-500" />
        <p className="text-base font-semibold text-amber-800">Paiement reçu, en cours de vérification</p>
        <p className="mt-1 text-sm text-gray-600">
          Notre équipe contrôle votre paiement et vous recontacte rapidement. Inutile de payer à nouveau.
        </p>
        <Link href={retour} className={BOUTON}>
          Retour
        </Link>
      </div>
    )
  }

  if (phase === 'tardif') {
    return (
      <div role="status" className={`${CARTE} border-amber-200`}>
        <Clock className="mx-auto mb-3 h-8 w-8 text-amber-500" />
        <p className="text-base font-semibold text-amber-800">Paiement en cours de confirmation</p>
        <p className="mt-1 text-sm text-gray-600">
          Si vous avez payé, votre inscription se met à jour automatiquement dès que le paiement est validé. Sinon,
          vous pouvez le relancer.
        </p>
        <Link href={retour} className={BOUTON}>
          Retour
        </Link>
      </div>
    )
  }

  if (phase === 'introuvable') {
    return (
      <div role="status" className={`${CARTE} border-[#f0ebe3]`}>
        <XCircle className="mx-auto mb-3 h-8 w-8 text-gray-400" />
        <p className="text-base font-semibold text-gray-900">Paiement introuvable</p>
        <p className="mt-1 text-sm text-gray-600">Ce lien de paiement n’est pas valide.</p>
        <Link href="/formations" className={BOUTON}>
          Voir les formations
        </Link>
      </div>
    )
  }

  return (
    <div role="status" className={`${CARTE} border-[#f0ebe3]`}>
      <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-[#e97e42]" />
      <p className="text-base font-semibold text-gray-900">Vérification du paiement…</p>
      <p className="mt-1 text-sm text-gray-600">Cela prend quelques secondes. Gardez cette page ouverte.</p>
    </div>
  )
}
