import { estUuid } from '@/lib/entreprise/dossier-regles'
import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { lireDossierProspection, suivreProspect } from '@/lib/prospection/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

type Contexte = { params: Promise<{ id: string }> }

/** GET /api/agent/prospection/:id — le dossier de prospection complet d'une entreprise. */
export async function GET(request: Request, { params }: Contexte) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { id } = await params
  if (!estUuid(id)) return json({ error: 'Identifiant invalide.' }, 400)
  const dossier = await lireDossierProspection(createAdminClient(), id)
  if (!dossier) return json({ error: 'Entreprise prospectée introuvable.' }, 404)
  return json(dossier)
}

/** POST /api/agent/prospection/:id — suivi : étape, score, note, contacts et messages (relances). */
export async function POST(request: Request, { params }: Contexte) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { id } = await params
  if (!estUuid(id)) return json({ error: 'Identifiant invalide.' }, 400)
  const corps = await corpsJson(request)
  if (corps === undefined) return json({ error: 'Corps JSON attendu.' }, 400)
  const r = await suivreProspect(createAdminClient(), id, corps, { type: 'agent' })
  if (!r.ok) return json({ error: r.error }, r.status)
  return json(r)
}
