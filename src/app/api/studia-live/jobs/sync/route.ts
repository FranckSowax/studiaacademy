import { NextRequest, NextResponse } from 'next/server'
import { notifierFormateurs } from '@/lib/formateur/notifications'
import { envoyerBilansCadeaux } from '@/lib/cadeaux/bilan'
import { rattraperCadeauxImpayes } from '@/lib/cadeaux/rattrapage'
import { purgerReponsesAnciennes } from '@/lib/entreprise/relance-acces'
import { purgerSuivisAnciens } from '@/lib/entreprise/suivi-acces'
import { checkCronAuth } from '@/lib/inbox/cron-auth'
import { liaisonLiveConfiguree } from '@/lib/studia-live/pilotage'
import { synchroniserSessionsLive } from '@/lib/studia-live/suivi'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * Tâche planifiée (chaque nuit) : synchronise le suivi avec les sessions
 * clôturées de Studia Live, comme le bouton de l'admin.
 * En-tête attendu : Authorization: Bearer <INBOX_CRON_SECRET>, le secret
 * des autres tâches planifiées. La réponse ne contient que des compteurs.
 * Envoie aussi les bilans hebdomadaires des cadeaux (clé `bilans`) et annule
 * les cadeaux impayés dont le paiement a échoué (clé `rattrapage`), et efface
 * les réponses aux relances de plus de 12 mois (clé `reponsesPurgees`).
 */
export async function POST(request: NextRequest) {
  const auth = checkCronAuth(request.headers.get('authorization'))
  if (auth === 'unconfigured') return NextResponse.json({ error: 'INBOX_CRON_SECRET non configuré' }, { status: 503 })
  if (auth === 'denied') return NextResponse.json({ error: 'Accès refusé' }, { status: 401 })

  const admin = createAdminClient()
  // WHY: les bilans envoyés aux acheteurs de cadeaux ne dépendent pas de Studia
  // Live — ils partent même si la liaison n'est pas configurée ou échoue, et ne
  // doivent jamais faire échouer la tâche nocturne.
  let bilans: Awaited<ReturnType<typeof envoyerBilansCadeaux>> | null = null
  try {
    bilans = await envoyerBilansCadeaux(admin)
  } catch {
    console.error('[cadeaux] bilans impossibles')
  }
  // WHY: rattrape les cadeaux dont l'annulation à l'échec du paiement a échoué
  // (places retenues pour rien) ; ne dépend ni de Studia Live ni de l'e-mail.
  let rattrapage: Awaited<ReturnType<typeof rattraperCadeauxImpayes>> | null = null
  try {
    rattrapage = await rattraperCadeauxImpayes(admin)
  } catch {
    console.error('[cadeaux] rattrapage impossible')
  }
  // WHY: les réponses aux relances sont nominatives ; elles sont effacées au bout
  // de 12 mois, que la liaison Studia Live fonctionne ou non.
  let reponsesPurgees: number | null = null
  try {
    reponsesPurgees = await purgerReponsesAnciennes(admin, Date.now())
  } catch {
    console.error('[relances] purge impossible')
  }
  let suivisPurges: number | null = null
  try {
    suivisPurges = await purgerSuivisAnciens(admin, Date.now())
  } catch {
    console.error('[suivi] purge impossible')
  }
  if (!liaisonLiveConfiguree()) {
    return NextResponse.json({ error: 'Liaison Studia Live non configurée', bilans, rattrapage, reponsesPurgees, suivisPurges }, { status: 503 })
  }

  const r = await synchroniserSessionsLive(admin)
  // WHY: les rappels de la veille ne dépendent pas de Studia Live — ils partent
  // même si la synchronisation a échoué.
  // Les notifications ne doivent jamais faire échouer la tâche nocturne.
  let notifications: Awaited<ReturnType<typeof notifierFormateurs>> | null = null
  try {
    notifications = await notifierFormateurs(admin)
  } catch {
    console.error('[studia-live] notifications formateurs impossibles')
  }
  return r.ok
    ? NextResponse.json({ ...r.bilan, notifications, bilans, rattrapage, reponsesPurgees, suivisPurges })
    : NextResponse.json({ error: r.message, notifications, bilans, rattrapage, reponsesPurgees, suivisPurges }, { status: 502 })
}
