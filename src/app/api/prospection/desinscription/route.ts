import { NextResponse } from 'next/server'
import { originePublique } from '@/lib/http/origine'
import { cleAgent, verifierDesinscription } from '@/lib/prospection/regles'
import { desinscrire } from '@/lib/prospection/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/prospection/desinscription?c=&s= — désinscription en un clic depuis la messagerie
 * (en-tête List-Unsubscribe-Post, RFC 8058). Le lien est signé : rien d'autre n'est accepté.
 */
export async function POST(request: Request) {
  const url = new URL(request.url)
  const secret = cleAgent()
  const contact = url.searchParams.get('c')
  if (!secret || !verifierDesinscription(secret, contact, url.searchParams.get('s'))) {
    return NextResponse.json({ error: 'Lien invalide.' }, { status: 400 })
  }
  const ok = await desinscrire(createAdminClient(), contact!)
  return NextResponse.json({ ok }, { status: ok ? 200 : 500 })
}

/** GET : renvoie vers la page qui demande confirmation (un aperçu de lien ne désinscrit personne). */
export async function GET(request: Request) {
  const url = new URL(request.url)
  return NextResponse.redirect(new URL(`/desinscription${url.search}`, originePublique(request)))
}
