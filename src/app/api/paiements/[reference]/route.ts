import { NextRequest, NextResponse } from 'next/server'
import { clientIpFrom, consumeRateLimit } from '@/lib/security/rate-limit'
import { PAYMENT_RATE_LIMITS } from '@/lib/ebilling/fia-paiement'
import { REFERENCE_RE } from '@/lib/ebilling/rules'
import { suivrePaiement } from '@/lib/ebilling/suivi'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Statut d'un paiement Mobile Money (interrogé par la page de retour toutes
 * les 3 s). Ne renvoie que `status` (pending, success, failed, a_verifier) et
 * la page où poursuivre ; la référence est imprévisible.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params
  if (!REFERENCE_RE.test(reference)) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 })

  const ip = clientIpFrom(request.headers)
  if (!(await consumeRateLimit(`paiement:status:ip:${ip}`, PAYMENT_RATE_LIMITS.statusPerIp))) {
    return NextResponse.json({ error: 'Trop de requêtes.' }, { status: 429 })
  }

  const suivi = await suivrePaiement(reference)
  if (!suivi) return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 })
  return NextResponse.json(suivi)
}
