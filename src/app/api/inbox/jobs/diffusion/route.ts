import { NextRequest, NextResponse } from 'next/server'
import { parseDripSlot } from '@/lib/diffusion/rules'
import { runAllDrips } from '@/lib/diffusion/runner'
import { passerAlertesConcours } from '@/lib/concours/alertes'
import { passerSuiviConcours } from '@/lib/concours/suivi'
import { checkCronAuth } from '@/lib/inbox/cron-auth'
import { purgeExpiredLibrary } from '@/lib/inbox/library-purge'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * Tâche planifiée : passage horaire de la diffusion (chaque heure, à la minute 10).
 * Toutes les campagnes l'une après l'autre ; le verrou empêche tout doublon dans l'heure.
 * Supprime ensuite les fichiers de la médiathèque de plus de 3 jours (passage normal uniquement).
 * Prépare enfin les messages du suivi des candidats aux concours (envoyés seulement si l'admin l'a choisi).
 * Prévient aussi les personnes inscrites à l'alerte d'un concours dont la date vient d'être publiée.
 * Corps facultatif : { "slot": N, "dry": true, "force": true }.
 */
export async function POST(request: NextRequest) {
  const auth = checkCronAuth(request.headers.get('authorization'))
  if (auth === 'unconfigured') return NextResponse.json({ error: 'INBOX_CRON_SECRET non configuré' }, { status: 503 })
  if (auth === 'denied') return NextResponse.json({ error: 'Accès refusé' }, { status: 401 })

  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const admin = createAdminClient()
  const results = await runAllDrips(admin, {
    actor: 'cron',
    slot: body.slot === undefined ? undefined : parseDripSlot(body.slot),
    dry: body.dry === true,
    force: body.force === true,
  })

  // Un essai (dry, force ou campagne ciblée) ne supprime rien ; un échec ici ne masque pas la diffusion.
  let purged: number | null = null
  let suivi: Awaited<ReturnType<typeof passerSuiviConcours>> = null
  let alertes: Awaited<ReturnType<typeof passerAlertesConcours>> = null
  if (body.dry !== true && body.force !== true && body.slot === undefined) {
    try {
      purged = await purgeExpiredLibrary(admin)
      if (purged) console.info(`[inbox-library] ${purged} fichier(s) de plus de 3 jours supprimé(s)`)
    } catch (error) {
      console.error('[inbox-library] suppression automatique :', error instanceof Error ? error.message : 'erreur')
    }
    try {
      suivi = await passerSuiviConcours(admin)
    } catch (error) {
      console.error('[concours-suivi] passage :', error instanceof Error ? error.message : 'erreur')
    }
    try {
      alertes = await passerAlertesConcours(admin)
    } catch (error) {
      console.error('[concours-alertes] passage :', error instanceof Error ? error.message : 'erreur')
    }
  }
  return NextResponse.json({ results, purged, suivi, alertes })
}
