import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { InboxSendError, MAX_TEXT_LENGTH, sendFromInbox } from '@/lib/inbox/send'
import { onceErrorStatus, requestIdOf, runOnce } from '@/lib/inbox/send-requests'
import { WahaSendError } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SendSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string().min(1).max(MAX_TEXT_LENGTH) }),
  z.object({
    kind: z.literal('library'),
    libraryId: z.string().regex(UUID_RE),
    caption: z.string().max(1000).optional(),
  }),
])

/**
 * Envoie une réponse (texte, ou fichier de la médiathèque) au client.
 * L'auteur est enregistré ; la conversation est attribuée à la première
 * personne qui répond.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })

  const body: unknown = await request.json().catch(() => null)
  const parsed = SendSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Message invalide' }, { status: 400 })

  try {
    // Une même demande (double-clic, nouvel essai) ne part qu'une fois.
    const once = await runOnce({ requestId: requestIdOf(body), conversationId: id, kind: parsed.data.kind, actorId: me.id }, () =>
      sendFromInbox(me, id, parsed.data),
    )
    if (once.replayed) return NextResponse.json({ ok: true, replayed: true, message: null })
    return NextResponse.json({ ok: true, message: once.value })
  } catch (error) {
    const status = onceErrorStatus(error)
    if (status) return NextResponse.json({ ok: false, error: (error as Error).message }, { status })
    if (error instanceof InboxSendError || error instanceof WahaSendError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 502 })
    }
    console.error('[inbox-send]', error instanceof Error ? error.message : 'erreur')
    return NextResponse.json({ ok: false, error: "L'envoi a échoué" }, { status: 500 })
  }
}
