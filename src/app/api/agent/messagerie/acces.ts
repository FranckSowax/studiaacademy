import type { NextResponse } from 'next/server'
import { cleMessagerie } from '@/lib/agent-messagerie/regles'
import { json } from '@/lib/prospection/agent-acces'
import { autoriseAgent } from '@/lib/prospection/regles'

/**
 * `Authorization: Bearer <AGENT_MESSAGERIE_KEY>`. Clé à part : celle des agents
 * de prospection et de veille ne doit pas ouvrir les conversations des clients.
 */
export function refusMessagerie(request: Request): NextResponse | null {
  const cle = cleMessagerie()
  if (!cle) return json({ error: 'AGENT_MESSAGERIE_KEY non configurée.' }, 503)
  return autoriseAgent(request.headers.get('authorization'), cle) ? null : json({ error: 'Non autorisé.' }, 401)
}

/** Erreur inattendue : journalisée sans contenu de message. */
export function echec(error: unknown): NextResponse {
  console.error('[agent-messagerie]', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
  return json({ error: 'Opération impossible.' }, 500)
}
