import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { depotPourAgent } from '@/lib/formateur/depots-agent'
import { lireDepots } from '@/lib/formateur/depots'
import { estStatutDepot, STATUTS_DEPOT } from '@/lib/formateur/depots-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * API de l'agent formateurs. Même clé que l'agent de prospection :
 * `Authorization: Bearer <AGENT_PROSPECTION_KEY>`.
 *
 * GET /api/agent/formateurs?statut=&depuis= — formations déposées, les plus
 * récentes d'abord. `depuis` (date ISO) filtre sur le dernier changement.
 */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { searchParams } = new URL(request.url)
  const statut = searchParams.get('statut') || undefined
  const depuis = searchParams.get('depuis') || undefined
  if (statut !== undefined && !estStatutDepot(statut)) return json({ error: `Statut inconnu. Valeurs : ${STATUTS_DEPOT.join(', ')}.` }, 400)
  const date = depuis ? new Date(depuis) : null
  if (date && Number.isNaN(date.getTime())) return json({ error: 'Date « depuis » illisible (format ISO attendu).' }, 400)

  const { depots, erreur } = await lireDepots(createAdminClient(), { statut, depuis: date?.toISOString() })
  if (erreur) return json({ error: erreur }, 500)
  return json({ depots: depots.map(depotPourAgent) })
}
