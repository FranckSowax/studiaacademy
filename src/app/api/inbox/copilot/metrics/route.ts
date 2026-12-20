import { NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { getCopilotMetrics } from '@/lib/copilot/metrics'

export const dynamic = 'force-dynamic'

/** Mesures du copilote sur trente jours, réservées aux administrateurs. */
export async function GET() {
  const me = await getInboxIdentity()
  if (me?.role !== 'admin') return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    return NextResponse.json(await getCopilotMetrics())
  } catch (error) {
    console.error('[copilot-metrics]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return NextResponse.json({ error: 'Mesures indisponibles' }, { status: 500 })
  }
}
