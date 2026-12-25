import { estUuid } from '@/lib/entreprise/dossier-regles'
import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { preparerEmailRh } from '@/lib/prospection/rh'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/agent/prospection/rh/:contactId/email — prépare l'e-mail HTML et le diagnostic. Le texte est
 * écrit par le serveur ; rien ne part sans la validation de Franck. `?refaire=1` remplace un message non envoyé.
 */
export async function POST(request: Request, { params }: { params: Promise<{ contactId: string }> }) {
  const refus = refusAgent(request)
  if (refus) return refus
  const { contactId } = await params
  if (!estUuid(contactId)) return json({ error: 'Identifiant invalide.' }, 400)
  const refaire = new URL(request.url).searchParams.get('refaire') === '1'
  const r = await preparerEmailRh(createAdminClient(), contactId, { type: 'agent' }, { refaire })
  return r.ok ? json(r, 201) : json({ error: r.error }, r.status)
}
