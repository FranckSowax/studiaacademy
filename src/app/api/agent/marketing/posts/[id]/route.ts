import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { deciderPost, lirePost, marquerPublication } from '@/lib/marketing/service'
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
 * { statut: "retire", commentaire? } retire une publication encore en attente de vote (elle passe « refuse ») :
 * Maya s'en sert quand elle regroupe ou remplace une publication. Rien n'est publié.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { id } = await params
  if (!UUID_RE.test(id)) return json({ error: 'Identifiant invalide.' }, 400)
  const corps = (await corpsJson(request)) as { statut?: unknown; publication?: unknown; commentaire?: unknown } | undefined
  if (corps?.statut === 'retire') {
    const motif = typeof corps.commentaire === 'string' && corps.commentaire.trim() ? corps.commentaire.trim() : 'Retirée par Maya.'
    const ok = await deciderPost(createAdminClient(), id, 'refuse', motif)
    return ok ? json({ ok: true }) : json({ error: 'Seule une publication en attente peut être retirée.' }, 409)
  }
  const statut = corps?.statut === 'publie' || corps?.statut === 'echec' ? corps.statut : null
  if (!statut) return json({ error: '« statut » : publie, echec ou retire.' }, 400)
  const publication = corps?.publication && typeof corps.publication === 'object' && !Array.isArray(corps.publication) ? (corps.publication as Record<string, unknown>) : {}
  const r = await marquerPublication(createAdminClient(), id, statut, publication)
  if (r === 'non_valide') return json({ error: 'Publication non validée par Franck : rien ne doit être publié.' }, 409)
  if (r === 'erreur') return json({ error: 'Mise à jour impossible.' }, 500)
  return json({ ok: true })
}
