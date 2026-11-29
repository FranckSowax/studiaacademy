import { NextRequest, NextResponse } from 'next/server'
import { checkCronAuth } from '@/lib/inbox/cron-auth'
import { reconcilePayments } from '@/lib/ebilling/fia-paiement'
import { reconcileTargetPayments } from '@/lib/ebilling/paiement-cible'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * Tâche planifiée (toutes les 2 à 5 min) : réconcilie les paiements Mobile Money.
 * WHY: notre serveur ne reçoit aucune notification de paiement — sans cette
 * tâche, un paiement fait après la fermeture de la page ne serait jamais
 * confirmé, et une facture abandonnée n'expirerait jamais.
 * En-tête : Authorization: Bearer <INBOX_CRON_SECRET>.
 */
export async function POST(request: NextRequest) {
  const auth = checkCronAuth(request.headers.get('authorization'))
  if (auth === 'unconfigured') return NextResponse.json({ error: 'INBOX_CRON_SECRET non configuré' }, { status: 503 })
  if (auth === 'denied') return NextResponse.json({ error: 'Accès refusé' }, { status: 401 })
  const fia = await reconcilePayments()
  // Le verrou est pris par la première réconciliation : si elle est déjà en
  // cours ailleurs, on ne lance pas non plus la seconde.
  if (fia.skipped) return NextResponse.json({ fia })
  return NextResponse.json({ fia, inscriptions: await reconcileTargetPayments() })
}
