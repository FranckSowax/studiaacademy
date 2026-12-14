import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { envoiAutomatique, plafonds } from '@/lib/prospection/regles'
import { creerProspect, lireProspects } from '@/lib/prospection/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/**
 * GET /api/agent/prospection — les entreprises prospectées (contacts, diagnostic, derniers messages)
 * et le mode d'envoi. Sert à l'agent pour éviter les doublons et choisir les relances.
 */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const prospects = await lireProspects(createAdminClient())
  if (!prospects) return json({ error: 'Lecture impossible.' }, 500)
  return json({ envoi_automatique: envoiAutomatique(), plafonds_jour: plafonds(), prospects })
}

/**
 * POST /api/agent/prospection — crée une entreprise prospectée : fiche du diagnostic, brief, score,
 * contacts sourcés et messages. 409 avec `id` si l'entreprise existe déjà.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const corps = await corpsJson(request)
  if (corps === undefined) return json({ error: 'Corps JSON attendu.' }, 400)
  const r = await creerProspect(createAdminClient(), corps, { type: 'agent' })
  if (!r.ok) return json({ error: r.error, ...(r.id ? { id: r.id } : {}) }, r.status)
  return json(r, 201)
}
