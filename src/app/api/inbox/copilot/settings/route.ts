import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { copilotForcedOff, getCopilotSettings, saveCopilotSettings } from '@/lib/copilot/service'

export const dynamic = 'force-dynamic'

/** Réglages du copilote : lecture pour l'équipe, modification par les admins (journalisée). */
export async function GET() {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  return NextResponse.json({
    settings: await getCopilotSettings(),
    forcedOff: copilotForcedOff(),
    canEdit: me.role === 'admin',
  })
}

export async function PUT(request: NextRequest) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  if (me.role !== 'admin') {
    return NextResponse.json({ error: 'Seuls les administrateurs modifient les réglages du copilote' }, { status: 403 })
  }
  const body = (await request.json().catch(() => null)) as { settings?: unknown } | null
  if (!body || typeof body.settings !== 'object' || body.settings === null || Array.isArray(body.settings)) {
    return NextResponse.json({ error: 'Réglages attendus' }, { status: 400 })
  }
  try {
    return NextResponse.json({ settings: await saveCopilotSettings(me, body.settings), forcedOff: copilotForcedOff() })
  } catch {
    return NextResponse.json({ error: 'Enregistrement impossible' }, { status: 500 })
  }
}
