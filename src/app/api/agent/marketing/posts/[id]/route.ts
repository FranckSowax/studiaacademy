import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { lirePost, marquerPublication } from '@/lib/marketing/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** GET /api/agent/marketing/posts/<id> — une publication et sa décision. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { id } = await params
  if (!UUID_RE.test(id)) return json({ error: 'Identifiant invalide.' }, 400)
  const post = await lirePost(createAdminClient(), id)
  return post ? json({ post }) : json({ error: 'Introuvable.' }, 404)
}

/**
 * POST /api/agent/marketing/posts/<id> — compte rendu de publication : { statut: "publie" | "echec", publication: { buffer: "...", ... } }.
 * Refusé (409) si la publication n'a pas été validée par Franck.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { id } = await params
  if (!UUID_RE.test(id)) return json({ error: 'Identifiant invalide.' }, 400)
  const corps = (await corpsJson(request)) as { statut?: unknown; publication?: unknown } | undefined
  const statut = corps?.statut === 'publie' || corps?.statut === 'echec' ? corps.statut : null
  if (!statut) return json({ error: '« statut » : publie ou echec.' }, 400)
  const publication = corps?.publication && typeof corps.publication === 'object' && !Array.isArray(corps.publication) ? (corps.publication as Record<string, unknown>) : {}
  const r = await marquerPublication(createAdminClient(), id, statut, publication)
  if (r === 'non_valide') return json({ error: 'Publication non validée par Franck : rien ne doit être publié.' }, 409)
  if (r === 'erreur') return json({ error: 'Mise à jour impossible.' }, 500)
  return json({ ok: true })
}
