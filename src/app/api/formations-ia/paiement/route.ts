import { NextRequest, NextResponse } from 'next/server'
import { clientIpFrom, consumeRateLimit } from '@/lib/security/rate-limit'
import { cheminPortail, isPaiementIntegreDisponible } from '@/lib/ebilling/client'
import { PAYMENT_RATE_LIMITS, startPayment } from '@/lib/ebilling/fia-paiement'
import { StartPaymentSchema } from '@/lib/ebilling/rules'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Lance le paiement Mobile Money d'une inscription Formations IA.
 * Corps : { code } — le montant est recalculé en base.
 * Réponse : { redirection } (page qui envoie sur le paiement) ou { paye: true }.
 */
export async function POST(request: NextRequest) {
  if (!isPaiementIntegreDisponible()) {
    return NextResponse.json({ error: 'Le paiement en ligne n’est pas disponible.' }, { status: 503 })
  }

  const parsed = StartPaymentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Demande invalide.' }, { status: 400 })

  const ip = clientIpFrom(request.headers)
  if (!(await consumeRateLimit(`paiement:start:ip:${ip}`, PAYMENT_RATE_LIMITS.startPerIp))) {
    return NextResponse.json({ error: 'Trop de tentatives. Réessayez plus tard ou contactez-nous sur WhatsApp.' }, { status: 429 })
  }

  const result = await startPayment(parsed.data.code)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  if (result.statut === 'success') return NextResponse.json({ paye: true })
  // « a_verifier » : paiement déjà reçu, la page de vérification l'explique.
  const redirection =
    result.statut === 'pending' ? cheminPortail(result.reference) : `/paiement/verification?ref=${result.reference}`
  return NextResponse.json({ redirection })
}
