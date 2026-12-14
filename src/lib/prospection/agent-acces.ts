import { NextResponse } from 'next/server'
import { autoriseAgent, cleAgent } from './regles'

const SANS_CACHE = { 'Cache-Control': 'no-store' }

/** Réponse JSON jamais mise en cache. */
export const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: SANS_CACHE })

/**
 * Contrôle d'accès de l'API de l'agent : `Authorization: Bearer <AGENT_PROSPECTION_KEY>`.
 * Renvoie une réponse d'erreur, ou null si l'appel est autorisé.
 * WHY: sans clé configurée (ou trop courte), l'API reste fermée — 503 plutôt que 401 pour le dire.
 */
export function refusAgent(request: Request): NextResponse | null {
  const cle = cleAgent()
  if (!cle) return json({ error: 'API de prospection non configurée.' }, 503)
  if (!autoriseAgent(request.headers.get('authorization'), cle)) return json({ error: 'Non autorisé.' }, 401)
  return null
}

/** Corps JSON de la requête, ou undefined s'il est illisible. */
export async function corpsJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return undefined
  }
}
