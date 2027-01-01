import { z } from 'zod'
import { chercher, rejouer, relever } from '@/lib/agent-messagerie/service'
import { corpsJson, json } from '@/lib/prospection/agent-acces'
import { echec, refusMessagerie } from './acces'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/agent/messagerie — conversations à traiter par l'agent du Terminal, et celles laissées (avec la raison).
 * ?rejeu=1 : derniers messages reçus, même répondus, pour un essai sans envoi.
 */
export async function GET(request: Request) {
  const refus = refusMessagerie(request)
  if (refus) return refus
  const rejeu = new URL(request.url).searchParams.has('rejeu')
  return (rejeu ? rejouer() : relever()).then((r) => json(r), echec)
}

const Recherche = z.object({ recherche: z.string().trim().min(3).max(60) })

/** POST { recherche } — par numéro ou nom. En POST : un numéro ne passe jamais par l'URL. */
export async function POST(request: Request) {
  const refus = refusMessagerie(request)
  if (refus) return refus
  const corps = Recherche.safeParse(await corpsJson(request))
  if (!corps.success) return json({ error: 'Corps attendu : { "recherche": "numéro ou nom" }.' }, 400)
  return chercher(corps.data.recherche).then((conversations) => json({ conversations }), echec)
}
