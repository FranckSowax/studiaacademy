import { estUuid } from '@/lib/entreprise/dossier-regles'
import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { majContactRh } from '@/lib/prospection/rh'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST /api/agent/prospection/rh/:contactId — adresse trouvée ou introuvable, poste vérifié. */
export async function POST(request: Request, { params }: { params: Promise<{ contactId: string }> }) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { contactId } = await params
  if (!estUuid(contactId)) return json({ error: 'Identifiant invalide.' }, 400)
  const corps = await corpsJson(request)
  if (corps === undefined) return json({ error: 'Corps JSON attendu.' }, 400)
  const r = await majContactRh(createAdminClient(), contactId, corps)
  return r.ok ? json(r) : json({ error: r.error }, r.status)
}
