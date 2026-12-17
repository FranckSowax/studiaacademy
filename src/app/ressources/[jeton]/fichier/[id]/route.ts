import { NextResponse } from 'next/server'
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
import { lireEspacePartage, urlFichier } from '@/lib/entreprise/ressources-acces'
import { clientIpFrom, consumeRateLimit, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const TELECHARGEMENTS_PAR_IP: RateLimitRule = { limit: 600, windowSeconds: 3600 }

/**
 * GET /ressources/[jeton]/fichier/[id] — vérifie le jeton, puis redirige
 * vers une URL signée de 5 minutes. Le bucket n'est jamais exposé.
 */
export async function GET(request: Request, { params }: { params: Promise<{ jeton: string; id: string }> }) {
  const { jeton, id } = await params
  if (!(await consumeRateLimit(`ressources-fichier:${clientIpFrom(request.headers)}`, TELECHARGEMENTS_PAR_IP))) {
    return new NextResponse('Trop de demandes. Réessayez dans quelques minutes.', { status: 429 })
  }
  const admin = createAdminClient()
  const espace = (await lireEspacePartage(admin, jeton)) ?? (await lireDestinataireParJeton(admin, jeton, Date.now()))?.espace ?? null
  const url = espace ? await urlFichier(admin, espace.id, id) : null
  if (!url) return new NextResponse('Fichier indisponible.', { status: 404 })
  return NextResponse.redirect(url, { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
}
