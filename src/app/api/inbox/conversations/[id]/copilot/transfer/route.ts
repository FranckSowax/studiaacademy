import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { getCopilotSettings } from '@/lib/copilot/service'
import { TaskError } from '@/lib/copilot/tasks'
import { requestTransfer } from '@/lib/copilot/transfer'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Propose la conversation à un collègue. Elle ne change de responsable que s'il accepte. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  if (!(await getCopilotSettings()).enabled) return NextResponse.json({ error: 'Le copilote est désactivé' }, { status: 409 })
  try {
    const task = await requestTransfer(id, await request.json().catch(() => null), { id: me.id, name: me.name, role: me.role })
    return NextResponse.json({ task }, { status: 201 })
  } catch (error) {
    if (error instanceof TaskError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[copilot-transfer]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return NextResponse.json({ error: 'Transfert indisponible' }, { status: 500 })
  }
}
