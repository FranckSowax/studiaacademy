import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { DossierError, getDossier, linkCompany, setStage } from '@/lib/copilot/dossier'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const BodySchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('stage'),
    pipeline: z.enum(['individual', 'company']),
    stage: z.string().min(1).max(40),
    lostReason: z.string().max(40).nullish(),
  }),
  z.object({ action: z.literal('company'), companyId: z.string().regex(UUID_RE).nullable() }),
])

function fail(error: unknown, tag: string) {
  if (error instanceof DossierError) return NextResponse.json({ error: error.message }, { status: error.status })
  console.error(tag, error instanceof Error ? error.message.slice(0, 120) : 'erreur')
  return NextResponse.json({ error: 'Dossier indisponible' }, { status: 500 })
}

/** Dossier de la conversation : étape, proposition, preuves, lien entreprise. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  try {
    return NextResponse.json({ dossier: await getDossier(id) })
  } catch (error) {
    return fail(error, '[copilot-dossier]')
  }
}

/** Change l'étape (vérifiée par le code) ou relie un dossier entreprise. Rien n'est envoyé. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Conversation introuvable' }, { status: 404 })
  const parsed = BodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Demande invalide' }, { status: 400 })
  const actor = { id: me.id, name: me.name }
  try {
    const dossier =
      parsed.data.action === 'stage'
        ? await setStage(id, parsed.data, actor)
        : await linkCompany(id, parsed.data.companyId, actor)
    return NextResponse.json({ dossier })
  } catch (error) {
    return fail(error, '[copilot-dossier]')
  }
}
