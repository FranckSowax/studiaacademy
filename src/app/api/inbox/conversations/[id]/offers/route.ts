import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { sendCoverFromInbox, sendOffersFromInbox } from '@/lib/inbox/offers'
import { MAX_INTRO, MAX_SELECTION } from '@/lib/inbox/offers-rules'
import { InboxSendError } from '@/lib/inbox/send'
import { onceErrorStatus, requestIdOf, runOnce } from '@/lib/inbox/send-requests'
import { WahaSendError } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY = z.string().max(60)

const Schema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('selection'),
    keys: z.array(KEY).min(1).max(MAX_SELECTION),
    intro: z.string().max(MAX_INTRO).optional(),
    covers: z.boolean().optional(),
    firstName: z.string().max(60).optional(),
  }),
  z.object({
    kind: z.literal('cover'),
    key: KEY,
    caption: z.string().max(4096).optional(),
    /** Proposition : le texte part même sans image utilisable. */
    textFallback: z.boolean().optional(),
  }),
])

/**
 * Envoie au client une sélection d'offres (fiches, covers, récapitulatif) ou
 * la cover d'une offre. Les textes et les prix sont relus en base.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })

  const body: unknown = await request.json().catch(() => null)
  const parsed = Schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Demande invalide' }, { status: 400 })
  const data = parsed.data

  try {
    // Une même demande (double-clic, nouvel essai) ne part qu'une fois ; seul le nombre
    // de messages envoyés est gardé pour répondre à un rejeu, jamais leur contenu.
    const once = await runOnce(
      { requestId: requestIdOf(body), conversationId: id, kind: data.kind, actorId: me.id },
      () =>
        data.kind === 'selection'
          ? sendOffersFromInbox(me, id, {
              keys: data.keys,
              intro: data.intro,
              covers: data.covers !== false,
              firstName: data.firstName,
            })
          : sendCoverFromInbox(me, id, data.key, data.caption ?? null, data.textFallback === true),
      { ref: (r) => ('sent' in r && typeof r.sent === 'number' ? { sent: r.sent } : null) },
    )
    if (once.replayed) return NextResponse.json({ ok: true, replayed: true, message: null, ...(once.result ?? {}) })
    return NextResponse.json({ ok: true, ...once.value })
  } catch (error) {
    const status = onceErrorStatus(error)
    if (status) return NextResponse.json({ ok: false, error: (error as Error).message }, { status })
    if (error instanceof InboxSendError || error instanceof WahaSendError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 502 })
    }
    console.error('[inbox-offers]', error instanceof Error ? error.message : 'erreur')
    return NextResponse.json({ ok: false, error: "L'envoi a échoué" }, { status: 500 })
  }
}
