import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { LotAgentSchema } from '@/lib/concours/regles'
import { enregistrerFichesAgent, lireInscriptions, lireTousConcours } from '@/lib/concours/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * API de Cléo, l'agent de veille des concours et certifications.
 * Même clé que l'agent de prospection : `Authorization: Bearer <AGENT_PROSPECTION_KEY>`.
 */

/** GET /api/agent/concours — toutes les fiches (brouillons compris) et le nombre de demandes reçues. */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const admin = createAdminClient()
  const [fiches, inscriptions] = await Promise.all([lireTousConcours(admin), lireInscriptions(admin, 1000)])
  if (!fiches || !inscriptions) return json({ error: 'Lecture impossible.' }, 500)
  const parStatut: Record<string, number> = {}
  for (const i of inscriptions) parStatut[i.statut] = (parStatut[i.statut] ?? 0) + 1
  return json({
    fiches: fiches.map((f) => ({ ...f, notes_internes: undefined })),
    demandes: { total: inscriptions.length, par_statut: parStatut },
  })
}

/**
 * POST /api/agent/concours — `{ fiches: [...] }` : crée ou met à jour des fiches (clé `ref_agent`).
 * Une nouvelle fiche arrive en brouillon ; l'équipe la publie depuis /admin/concours.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const corps = await corpsJson(request)
  const lot = LotAgentSchema.safeParse(corps)
  if (!lot.success) return json({ error: 'Corps attendu : { "fiches": [ ... ] } (1 à 100 fiches).' }, 400)
  const r = await enregistrerFichesAgent(createAdminClient(), lot.data.fiches)
  const status = r.enregistrees.length ? (r.refusees.length ? 207 : 200) : 422
  return json(r, status)
}
