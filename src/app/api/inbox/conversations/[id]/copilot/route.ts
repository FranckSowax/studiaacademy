import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity, type InboxIdentity } from '@/lib/inbox/identity'
import { analyzeForCopilot, SKIP_MESSAGES } from '@/lib/copilot/analyze'
import { getCopilotPanel } from '@/lib/copilot/panel-state'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Guard = { ok: false; response: NextResponse } | { ok: true; me: InboxIdentity; id: string }

async function guard(params: Promise<{ id: string }>): Promise<Guard> {
  const me = await getInboxIdentity()
  if (!me) return { ok: false, response: NextResponse.json({ error: 'Accès refusé' }, { status: 403 }) }
  const { id } = await params
  if (!UUID_RE.test(id)) return { ok: false, response: NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 }) }
  return { ok: true, me, id }
}

async function panelResponse(id: string, extra: Record<string, unknown> = {}) {
  try {
    return NextResponse.json({ panel: await getCopilotPanel(id), ...extra })
  } catch {
    return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  }
}

/** État du panneau du copilote (lecture seule, aucun appel au modèle). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(params)
  if (!g.ok) return g.response
  return panelResponse(g.id)
}

/**
 * Analyse (ou ré-analyse) la conversation, puis renvoie l'état du panneau.
 * Un refus (verrou, plafond, modèle absent) n'est pas une erreur HTTP : le
 * panneau reste affiché avec la dernière analyse connue et la raison.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(params)
  if (!g.ok) return g.response
  const outcome = await analyzeForCopilot(g.id, g.me)
  return panelResponse(g.id, {
    outcome: outcome.status === 'analyzed' ? outcome : { ...outcome, message: SKIP_MESSAGES[outcome.code] },
  })
}
