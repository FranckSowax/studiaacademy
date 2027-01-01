import { ActionAgentSchema, agir, dossier } from '@/lib/agent-messagerie/service'
import { corpsJson, json } from '@/lib/prospection/agent-acces'
import { echec, refusMessagerie } from '../acces'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

type Ctx = { params: Promise<{ id: string }> }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** GET ?concours=slug,slug — le fil, les pages concours (celles dont parle le client par défaut) et le catalogue. */
export async function GET(request: Request, { params }: Ctx) {
  const refus = refusMessagerie(request)
  if (refus) return refus
  const { id } = await params
  if (!UUID_RE.test(id)) return json({ error: 'Conversation introuvable.' }, 404)
  const slugs = (new URL(request.url).searchParams.get('concours') ?? '').split(',').filter(Boolean).slice(0, 6)
  return dossier(id, slugs).then((d) => (d ? json(d) : json({ error: 'Conversation introuvable.' }, 404)), echec)
}

/** POST — repondre, transmettre, classer ou stop. Refusé (409) si la conversation n'attend plus l'agent. */
export async function POST(request: Request, { params }: Ctx) {
  const refus = refusMessagerie(request)
  if (refus) return refus
  const { id } = await params
  if (!UUID_RE.test(id)) return json({ error: 'Conversation introuvable.' }, 404)
  const action = ActionAgentSchema.safeParse(await corpsJson(request))
  if (!action.success) return json({ error: 'Action invalide.', details: action.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`) }, 400)
  return agir(id, action.data).then((r) => (r.ok ? json(r) : json({ error: r.error }, r.status)), echec)
}
