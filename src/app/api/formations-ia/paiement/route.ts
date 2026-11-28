import { NextRequest, NextResponse } from 'next/server'
import { clientIpFrom, consumeRateLimit } from '@/lib/security/rate-limit'
import { isEbillingConfigured } from '@/lib/ebilling/client'
import { PAYMENT_RATE_LIMITS, startPayment } from '@/lib/ebilling/fia-paiement'
import { StartPaymentSchema, toLocalMsisdn } from '@/lib/ebilling/rules'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Lance le paiement Mobile Money d'une inscription Formations IA.
 * Corps : { code, telephone, operateur } — le montant est recalculé en base.
 */
export async function POST(request: NextRequest) {
  if (!isEbillingConfigured()) {
    return NextResponse.json({ error: 'Le paiement en ligne n’est pas disponible.' }, { status: 503 })
  }

  const parsed = StartPaymentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Demande invalide.' }, { status: 400 })

  const msisdn = toLocalMsisdn(parsed.data.telephone)
  if (!msisdn) return NextResponse.json({ error: 'Numéro Mobile Money invalide.' }, { status: 400 })

  const ip = clientIpFrom(request.headers)
  const allowed =
    (await consumeRateLimit(`ebilling:start:ip:${ip}`, PAYMENT_RATE_LIMITS.startPerIp)) &&
    (await consumeRateLimit(`ebilling:push:${msisdn}`, PAYMENT_RATE_LIMITS.pushPerMsisdn))
  if (!allowed) {
    return NextResponse.json({ error: 'Trop de tentatives. Réessayez plus tard ou contactez-nous sur WhatsApp.' }, { status: 429 })
  }

  const result = await startPayment(parsed.data.code, msisdn, parsed.data.operateur)
  if (!result.ok) {
    return NextResponse.json({ error: result.error, paiementId: result.paiementId }, { status: result.status })
  }
  return NextResponse.json({ paiementId: result.paiementId, statut: result.statut })
}
