import { NextRequest, NextResponse } from 'next/server'
import { clientIpFrom, consumeRateLimit } from '@/lib/security/rate-limit'
import { PAYMENT_RATE_LIMITS } from '@/lib/ebilling/fia-paiement'
import { refreshTargetPayment } from '@/lib/ebilling/paiement-cible'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * État d'un paiement Mobile Money d'inscription (polling du navigateur).
 * Ne renvoie que le statut ; l'identifiant est un UUID non devinable.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 })

  const ip = clientIpFrom(request.headers)
  if (!(await consumeRateLimit(`ebilling:status:ip:${ip}`, PAYMENT_RATE_LIMITS.statusPerIp))) {
    return NextResponse.json({ error: 'Trop de requêtes.' }, { status: 429 })
  }

  const statut = await refreshTargetPayment(id)
  if (!statut) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 })
  return NextResponse.json({ statut })
}
