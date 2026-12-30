import { NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { loadOffers } from '@/lib/inbox/offers'

export const dynamic = 'force-dynamic'

/** Offres proposables depuis la messagerie : formations en ligne, ateliers métier, événements à venir. */
export async function GET() {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    return NextResponse.json({ items: await loadOffers() }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Offres indisponibles' }, { status: 503 })
  }
}
