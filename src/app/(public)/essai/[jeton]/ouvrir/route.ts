import { NextResponse } from 'next/server'
import { estJeton } from '@/lib/formateur/depots-regles'
import { lireEssaiProspect, ouvrirEssaiProspect } from '@/lib/prospection/essais'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /essai/<jeton>/ouvrir — démarre ou reprend l'essai de 48 h, puis envoie sur Studia Live.
 * WHY: POST et non GET ; les antivirus de messagerie ouvrent les liens reçus et lanceraient les 48 h.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  // Location relative : derrière le proxy, l'adresse de la requête est interne au conteneur.
  const vers = (cible: string) => new NextResponse(null, { status: 303, headers: { 'Cache-Control': 'no-store', Location: cible } })
  if (!estJeton(jeton)) return vers('/formations/en-ligne')
  const page = `/essai/${jeton}`
  if (!(await consumeRateLimit(`essai-prospect:jeton:${jeton}`, RATE_LIMITS.essaiProspectPerJeton))) return vers(`${page}?erreur=1`)
  const admin = createAdminClient()
  const { essai } = await lireEssaiProspect(admin, jeton)
  if (!essai) return vers(page)
  const adresse = await ouvrirEssaiProspect(admin, essai, new Date())
  return vers(adresse ?? `${page}?erreur=1`)
}
