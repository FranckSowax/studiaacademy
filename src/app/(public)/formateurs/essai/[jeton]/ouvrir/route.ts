import { NextResponse } from 'next/server'
import { lireEssai, ouvrirEssai } from '@/lib/formateur/essais'
import { etatEssai } from '@/lib/formateur/essais-regles'
import { estJeton } from '@/lib/formateur/depots-regles'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /formateurs/essai/<jeton>/ouvrir — démarre ou reprend l'essai, puis
 * envoie sur Studia Live avec un ticket à usage unique.
 * WHY: POST et non GET ; l'aperçu d'un lien dans WhatsApp ne lance pas les 24 h.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  // Location relative : derrière le proxy, l'adresse de la requête est interne au conteneur.
  const vers = (cible: string) => new NextResponse(null, { status: 303, headers: { 'Cache-Control': 'no-store', Location: cible } })
  if (!estJeton(jeton)) return vers('/formateurs#essai')
  const page = `/formateurs/essai/${jeton}`
  if (!(await consumeRateLimit(`essai-formateur:jeton:${jeton}`, RATE_LIMITS.essaiFormateurPerJeton))) return vers(`${page}?erreur=1`)
  const admin = createAdminClient()
  const { essai } = await lireEssai(admin, jeton)
  if (!essai) return vers(page)
  const maintenant = new Date()
  if (etatEssai(essai, maintenant) === 'termine') return vers(page)
  return vers((await ouvrirEssai(admin, essai, maintenant)) ?? `${page}?erreur=1`)
}
