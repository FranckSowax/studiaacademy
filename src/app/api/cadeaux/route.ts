import { NextRequest, NextResponse } from 'next/server'
import { commanderCadeau } from '@/lib/cadeaux/commande'
import { CommandeCadeauSchema } from '@/lib/cadeaux/regles'
import { isPaiementIntegreDisponible } from '@/lib/ebilling/client'
import { clientIpFrom, consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * POST /api/cadeaux — commande d'une formation offerte.
 * Corps : { cible: { type, id }, acheteur, beneficiaires[], message? }.
 * Aucun prix n'est accepté : le serveur le relit en base.
 * Réponse : { redirection } vers la page qui ouvre le paiement.
 */
export async function POST(request: NextRequest) {
  if (!isPaiementIntegreDisponible()) {
    return NextResponse.json({ error: 'Le paiement en ligne n’est pas disponible pour le moment.' }, { status: 503 })
  }
  const parsed = CommandeCadeauSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Vérifiez les informations saisies.' }, { status: 400 })

  const ip = clientIpFrom(request.headers)
  if (!(await consumeRateLimit(`cadeau:ip:${ip}`, RATE_LIMITS.siteRequestPerIp))) {
    return NextResponse.json({ error: 'Trop de demandes. Réessayez dans une heure ou écrivez-nous sur WhatsApp.' }, { status: 429 })
  }

  const resultat = await commanderCadeau(parsed.data)
  if (!resultat.ok) return NextResponse.json({ error: resultat.error }, { status: resultat.status })
  return NextResponse.json({ redirection: resultat.redirection })
}
