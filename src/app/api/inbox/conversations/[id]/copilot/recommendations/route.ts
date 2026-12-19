import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { getRecommendations } from '@/lib/copilot/recommendations'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Trois offres au plus, classées par des règles visibles (lecture seule). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  try {
    return NextResponse.json({ result: await getRecommendations(id) })
  } catch (error) {
    console.error('[copilot-reco]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return NextResponse.json({ error: 'Recommandations indisponibles' }, { status: 500 })
  }
}
