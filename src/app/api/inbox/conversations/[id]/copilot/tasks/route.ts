import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { getCopilotSettings } from '@/lib/copilot/service'
import { createTask, listConversationTasks, TaskError, taskDefaults } from '@/lib/copilot/tasks'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(error: unknown) {
  if (error instanceof TaskError) return NextResponse.json({ error: error.message }, { status: error.status })
  console.error('[copilot-tasks]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
  return NextResponse.json({ error: 'Tâches indisponibles' }, { status: 500 })
}

/** Tâches de la conversation et valeurs proposées pour en créer une. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  try {
    const [tasks, defaults] = await Promise.all([listConversationTasks(id), taskDefaults()])
    return NextResponse.json({ ...tasks, defaults, me: { id: me.id, name: me.name } })
  } catch (error) {
    return fail(error)
  }
}

/** Crée une tâche (relance avec brouillon, rendez-vous, vérification, transfert). N'envoie rien. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  if (!(await getCopilotSettings()).enabled) return NextResponse.json({ error: 'Le copilote est désactivé' }, { status: 409 })
  try {
    const task = await createTask(id, await request.json().catch(() => null), { id: me.id, name: me.name })
    return NextResponse.json({ task }, { status: 201 })
  } catch (error) {
    return fail(error)
  }
}
