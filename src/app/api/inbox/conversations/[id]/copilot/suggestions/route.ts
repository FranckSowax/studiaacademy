import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity, type InboxIdentity } from '@/lib/inbox/identity'
import { generateSuggestions, recordSuggestionUsage } from '@/lib/copilot/suggest'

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

/**
 * Propose des réponses (une par stratégie), filtrées par le code.
 * Un refus (plafond, réclamation, modèle absent) n'est pas une erreur HTTP :
 * la raison est renvoyée en clair.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(params)
  if (!g.ok) return g.response
  return NextResponse.json({ outcome: await generateSuggestions(g.id, g.me) })
}

/** Mesure d'usage : suggestion choisie, envoyée telle quelle ou modifiée. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(params)
  if (!g.ok) return g.response
  const body: unknown = await request.json().catch(() => null)
  if (!(await recordSuggestionUsage(g.id, g.me, body))) {
    return NextResponse.json({ error: 'Usage invalide' }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}
