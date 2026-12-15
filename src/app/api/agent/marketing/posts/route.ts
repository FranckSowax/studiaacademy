import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { lirePost, STATUTS, type PostEntree, type Statut } from '@/lib/marketing/agent'
import { lirePosts, soumettreLot } from '@/lib/marketing/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** GET /api/agent/marketing/posts?statut=valide&lot=AAAA-MM-JJ — publications et leur décision. */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const q = new URL(request.url).searchParams
  const statut = (STATUTS as readonly string[]).includes(q.get('statut') ?? '') ? (q.get('statut') as Statut) : undefined
  const lot = DATE_RE.test(q.get('lot') ?? '') ? (q.get('lot') as string) : undefined
  const posts = await lirePosts(createAdminClient(), { statut, lot })
  if (!posts) return json({ error: 'Lecture impossible (migration 20261223120000_marketing_posts.sql appliquée ?).' }, 500)
  return json({ posts })
}

/**
 * POST /api/agent/marketing/posts — { lot: "AAAA-MM-JJ", posts: [{ numero, canaux, texte, sondage?, media_ids?, publier_le? }], envoyer?: false }.
 * Avec MARKETING_PUBLICATION_DIRECTE=1 : publications enregistrées « valide », seuls les médias partent dans le groupe.
 * envoyer: false n'envoie rien sur WhatsApp.
 * Enregistre chaque publication « en attente » et l'envoie seule sur WhatsApp au numéro de validation,
 * avec son lien Valider / Refuser. Rien n'est publié ici.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const corps = (await corpsJson(request)) as { lot?: unknown; posts?: unknown; envoyer?: unknown } | undefined
  const lot = typeof corps?.lot === 'string' && DATE_RE.test(corps.lot) ? corps.lot : null
  if (!lot) return json({ error: '« lot » (AAAA-MM-JJ) attendu.' }, 400)
  if (!Array.isArray(corps?.posts) || !corps.posts.length || corps.posts.length > 30) return json({ error: '« posts » : 1 à 30 publications.' }, 400)
  const posts: PostEntree[] = []
  for (const raw of corps.posts) {
    const r = lirePost(raw)
    if (!r.ok) return json({ error: r.error }, 400)
    posts.push(r.post)
  }
  if (new Set(posts.map((p) => p.numero)).size !== posts.length) return json({ error: 'Numéros en double dans le lot.' }, 400)
  const resultats = await soumettreLot(createAdminClient(), lot, posts, { envoyer: corps?.envoyer !== false })
  return json({ resultats }, resultats.some((r) => r.ok) ? 201 : 502)
}
