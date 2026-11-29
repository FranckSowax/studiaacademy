'use client'

import { useEffect, useRef } from 'react'
import { Loader2 } from 'lucide-react'

/**
 * Poste la facture vers la page de paiement dès l'affichage. Le bouton reste
 * là si l'envoi automatique ne part pas (JavaScript coupé, navigateur lent).
 *
 * @example
 * <RedirectionPaiement postUrl={postUrl} billId="5550012345" callbackUrl="https://…/paiement/verification?ref=…" />
 */
export function RedirectionPaiement({
  postUrl,
  billId,
  callbackUrl,
}: {
  postUrl: string
  billId: string
  callbackUrl: string
}) {
  const form = useRef<HTMLFormElement>(null)
  const envoye = useRef(false)

  useEffect(() => {
    if (envoye.current) return
    envoye.current = true
    form.current?.submit()
  }, [])

  return (
    <form
      ref={form}
      method="post"
      action={postUrl}
      className="w-full max-w-sm rounded-2xl border border-[#f0ebe3] bg-white p-6 text-center shadow-sm"
    >
      <input type="hidden" name="invoice_number" value={billId} />
      <input type="hidden" name="eb_callbackurl" value={callbackUrl} />
      <Loader2 className="mx-auto mb-3 h-7 w-7 animate-spin text-[#e97e42]" />
      <p role="status" className="text-sm font-semibold text-gray-900">
        Redirection vers le paiement Mobile Money…
      </p>
      <p className="mt-1 text-xs text-gray-600">
        Vous allez saisir votre numéro Airtel Money ou Moov Money sur la page suivante.
      </p>
      <button type="submit" className="mt-4 text-xs font-semibold text-[#e97e42] underline">
        Continuer si rien ne se passe
      </button>
    </form>
  )
}
