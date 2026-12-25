import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { compteursRh, importerRh, lireContactsRh } from '@/lib/prospection/rh'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/** GET /api/agent/prospection/rh — les contacts RH et leurs chiffres, sans aucune adresse e-mail. */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const contacts = await lireContactsRh(createAdminClient())
  if (!contacts) return json({ error: 'Lecture impossible.' }, 500)
  return json({ compteurs: compteursRh(contacts), contacts })
}

/**
 * POST /api/agent/prospection/rh — importe des contacts RH (50 au plus). `?simulation=1` renvoie le
 * plan sans rien écrire : { crees, completes, inchanges, a_verifier }.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const corps = await corpsJson(request)
  if (corps === undefined) return json({ error: 'Corps JSON attendu.' }, 400)
  const simulation = new URL(request.url).searchParams.get('simulation') === '1'
  const r = await importerRh(createAdminClient(), corps, { simulation })
  return r.ok ? json({ simulation, ...r.plan }) : json({ error: r.error }, r.status)
}
