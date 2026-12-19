import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { listActions, TaskError } from '@/lib/copilot/tasks'

export const dynamic = 'force-dynamic'

/** « Mes actions du jour » : tâches ouvertes en retard ou dues aujourd'hui (?scope=mine|all). */
export async function GET(request: NextRequest) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const scope = request.nextUrl.searchParams.get('scope') === 'all' ? 'all' : 'mine'
  try {
    return NextResponse.json(await listActions({ me: { id: me.id, name: me.name }, scope }))
  } catch (error) {
    if (error instanceof TaskError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[copilot-actions]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return NextResponse.json({ error: 'Actions indisponibles' }, { status: 500 })
  }
}
