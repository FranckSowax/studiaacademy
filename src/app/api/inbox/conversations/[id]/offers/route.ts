import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { sendCoverFromInbox, sendOffersFromInbox } from '@/lib/inbox/offers'
import { MAX_INTRO, MAX_SELECTION } from '@/lib/inbox/offers-rules'
import { InboxSendError } from '@/lib/inbox/send'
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

  const parsed = Schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Demande invalide' }, { status: 400 })

  try {
    const result =
      parsed.data.kind === 'selection'
        ? await sendOffersFromInbox(me, id, {
            keys: parsed.data.keys,
            intro: parsed.data.intro,
            covers: parsed.data.covers !== false,
            firstName: parsed.data.firstName,
          })
        : await sendCoverFromInbox(me, id, parsed.data.key, parsed.data.caption ?? null, parsed.data.textFallback === true)
    return NextResponse.json({ ok: true, ...result })
  } catch (error) {
    if (error instanceof InboxSendError || error instanceof WahaSendError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 502 })
    }
    console.error('[inbox-offers]', error instanceof Error ? error.message : 'erreur')
    return NextResponse.json({ ok: false, error: "L'envoi a échoué" }, { status: 500 })
  }
}
