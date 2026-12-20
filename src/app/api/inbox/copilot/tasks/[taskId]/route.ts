import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { closeTask, TaskError } from '@/lib/copilot/tasks'
import { answerTransfer } from '@/lib/copilot/transfer'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BodySchema = z.object({ status: z.enum(['done', 'cancelled', 'accepted', 'declined']) })

/** Ferme une tâche : faite ou annulée ; un transfert, accepté ou refusé par son destinataire. Une tâche déjà fermée répond 409. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { taskId } = await params
  if (!UUID_RE.test(taskId)) return NextResponse.json({ error: 'Tâche introuvable' }, { status: 404 })
  const parsed = BodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Demande invalide' }, { status: 400 })
  try {
    const { status } = parsed.data
    const actor = { id: me.id, name: me.name, role: me.role }
    const task =
      status === 'accepted' || status === 'declined' ? await answerTransfer(taskId, status, actor) : await closeTask(taskId, status, actor)
    return NextResponse.json({ task })
  } catch (error) {
    if (error instanceof TaskError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('[copilot-task]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return NextResponse.json({ error: 'Tâche non mise à jour' }, { status: 500 })
  }
}
