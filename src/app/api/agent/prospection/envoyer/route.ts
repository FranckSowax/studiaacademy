import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { envoiAutomatique } from '@/lib/prospection/regles'
import { envoyerEnAttente } from '@/lib/prospection/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

/**
 * POST /api/agent/prospection/envoyer — envoie les messages en attente (plafonds du jour, heures
 * ouvrées de Libreville). Sans effet quand l'envoi automatique est coupé.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  if (!envoiAutomatique()) return json({ envoyes: 0, raison: 'envoi automatique coupé : l’équipe envoie depuis l’admin' })
  return json(await envoyerEnAttente(createAdminClient()))
}
