import { NextRequest, NextResponse } from 'next/server'
import { parseDripSlot } from '@/lib/diffusion/rules'
import { runAllDrips } from '@/lib/diffusion/runner'
import { checkCronAuth } from '@/lib/inbox/cron-auth'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * Tâche planifiée : passage horaire de la diffusion (chaque heure, à la minute 10).
 * Toutes les campagnes l'une après l'autre ; le verrou empêche tout doublon dans l'heure.
 * Corps facultatif : { "slot": N, "dry": true, "force": true }.
 */
export async function POST(request: NextRequest) {
  const auth = checkCronAuth(request.headers.get('authorization'))
  if (auth === 'unconfigured') return NextResponse.json({ error: 'INBOX_CRON_SECRET non configuré' }, { status: 503 })
  if (auth === 'denied') return NextResponse.json({ error: 'Accès refusé' }, { status: 401 })

  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const results = await runAllDrips(createAdminClient(), {
    actor: 'cron',
    slot: body.slot === undefined ? undefined : parseDripSlot(body.slot),
    dry: body.dry === true,
    force: body.force === true,
  })
  return NextResponse.json({ results })
}
