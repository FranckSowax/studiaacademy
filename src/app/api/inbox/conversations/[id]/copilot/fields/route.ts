import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity, type InboxIdentity } from '@/lib/inbox/identity'
import { CorrectionError, resetCorrection, saveCorrection } from '@/lib/copilot/corrections'
import { getCopilotPanel } from '@/lib/copilot/panel-state'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Guard = { ok: false; response: NextResponse } | { ok: true; me: InboxIdentity; id: string; body: unknown }

async function guard(request: NextRequest, params: Promise<{ id: string }>): Promise<Guard> {
  const me = await getInboxIdentity()
  if (!me) return { ok: false, response: NextResponse.json({ error: 'Accès refusé' }, { status: 403 }) }
  const { id } = await params
  if (!UUID_RE.test(id)) return { ok: false, response: NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 }) }
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, response: NextResponse.json({ error: 'Correction attendue' }, { status: 400 }) }
  }
  return { ok: true, me, id, body }
}

async function run(g: Extract<Guard, { ok: true }>, action: () => Promise<unknown>) {
  try {
    await action()
    return NextResponse.json({ panel: await getCopilotPanel(g.id) })
  } catch (e) {
    if (e instanceof CorrectionError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: 'Enregistrement impossible' }, { status: 500 })
  }
}

/** Corrige, confirme ou efface une information (ou corrige l'intention). Journalisé. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, params)
  if (!g.ok) return g.response
  return run(g, () => saveCorrection(g.id, g.me, g.body))
}

/** Rend une information (ou l'intention) à l'analyse. Journalisé. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, params)
  if (!g.ok) return g.response
  return run(g, () => resetCorrection(g.id, g.me, g.body))
}
