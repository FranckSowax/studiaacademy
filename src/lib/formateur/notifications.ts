// ============================================
// Notifications du formateur — création et lecture (serveur uniquement)
// ============================================
// Table `notifications` existante. La création pour un autre compte passe par
// le service_role ; la lecture et le marquage par le compte lui-même (RLS).

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import { estAnimeePar } from './sessions-regles'
import { aujourdhuiLibreville } from './sessions'
import {
  demainDe,
  notificationRappel,
  notificationResultats,
  type ContenuNotification,
} from './notifications-regles'

type Admin = ReturnType<typeof createAdminClient>

/** Fenêtre des sessions clôturées pour lesquelles on annonce des résultats. */
const RESULTATS_JOURS = 14

/**
 * Compte du collaborateur, ou null s'il ne s'est jamais connecté.
 * WHY: une notification appartient à un utilisateur ; une fiche sans compte
 * n'en reçoit pas (l'e-mail d'attribution lui parvient toujours).
 */
async function compteDe(admin: Admin, collaboratorId: string): Promise<string | null> {
  const { data } = await admin.from('collaborators').select('user_id').eq('id', collaboratorId).maybeSingle()
  return (data?.user_id as string | null) ?? null
}

/**
 * Crée une notification pour un compte. `unique` : ne rien créer s'il en
 * existe déjà une de même titre et de même lien pour ce compte.
 * Ne lève jamais : l'échec d'une notification ne doit pas faire échouer
 * l'action qui la déclenche. Retourne true si une notification a été créée.
 */
export async function creerNotification(
  admin: Admin,
  userId: string,
  contenu: ContenuNotification,
  options: { unique?: boolean } = {},
): Promise<boolean> {
  try {
    if (options.unique) {
      const { data } = await admin
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .eq('title', contenu.title)
        .eq('link', contenu.link)
        .limit(1)
      if (data && data.length > 0) return false
    }
    const { error } = await admin.from('notifications').insert({ user_id: userId, ...contenu })
    if (error) console.error(`[notifications] création impossible: ${error.code ?? ''}`)
    return !error
  } catch {
    console.error('[notifications] création impossible')
    return false
  }
}

/** Notifie un collaborateur, s'il a un compte. */
export async function notifierCollaborateur(admin: Admin, collaboratorId: string, contenu: ContenuNotification): Promise<boolean> {
  const userId = await compteDe(admin, collaboratorId)
  return userId ? creerNotification(admin, userId, contenu) : false
}

export interface BilanNotifications {
  rappels: number
  resultats: number
}

/**
 * Notifications envoyées par la tâche nocturne : rappel la veille d'une
 * session attribuée, et résultats disponibles pour une session clôturée
 * récemment. Chacune n'est créée qu'une fois.
 *
 * @example
 * const bilan = await notifierFormateurs(createAdminClient())
 */
export async function notifierFormateurs(admin: Admin, maintenant: Date = new Date()): Promise<BilanNotifications> {
  const bilan: BilanNotifications = { rappels: 0, resultats: 0 }
  const aujourdhui = aujourdhuiLibreville(maintenant)

  // 1. Rappels : sessions attribuées dont la date est demain, pas encore clôturées.
  const { data: demain } = await admin
    .from('live_sessions_attributions')
    .select('live_session_id, code, titre, date_formation, collaborator_id')
    .eq('date_formation', demainDe(aujourdhui))
    .neq('statut_live', 'cloturee')
  for (const a of demain ?? []) {
    const userId = await compteDe(admin, a.collaborator_id as string)
    if (!userId) continue
    const contenu = notificationRappel({
      id: a.live_session_id as string,
      titre: a.titre as string,
      date: a.date_formation as string | null,
      code: a.code as string,
    })
    if (await creerNotification(admin, userId, contenu, { unique: true })) bilan.rappels += 1
  }

  // 2. Résultats : sessions clôturées récentes dont le détail est rapatrié.
  const depuis = new Date(maintenant.getTime() - RESULTATS_JOURS * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const suivi = await admin
    .from('live_sessions_suivi')
    .select('live_session_id, code, titre, date_formation, donnees')
    .gte('date_formation', depuis)
    .not('donnees', 'is', null)
  if (suivi.error) {
    if (!TABLE_ABSENTE.has(suivi.error.code ?? '')) console.error(`[notifications] lecture du suivi impossible: ${suivi.error.code ?? ''}`)
    return bilan
  }
  const { data: formateurs } = await admin
    .from('collaborators')
    .select('user_id, email')
    .eq('role', 'formateur')
    .eq('is_active', true)
    .not('user_id', 'is', null)
  for (const s of suivi.data ?? []) {
    const animateur = (s.donnees as { formateur?: { email?: string | null } | null } | null)?.formateur?.email
    const formateur = (formateurs ?? []).find((f) => estAnimeePar(animateur, (f.email as string | null) ?? null))
    if (!formateur?.user_id) continue
    const contenu = notificationResultats({
      id: s.live_session_id as string,
      titre: s.titre as string,
      date: s.date_formation as string | null,
      code: s.code as string,
    })
    if (await creerNotification(admin, formateur.user_id as string, contenu, { unique: true })) bilan.resultats += 1
  }
  return bilan
}

export interface NotificationFormateur {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

/** Les 50 dernières notifications du compte connecté, et le nombre de non lues. */
export async function lireMesNotifications(): Promise<{ notifications: NotificationFormateur[]; nonLues: number }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { notifications: [], nonLues: 0 }
  const [liste, compte] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, type, title, message, link, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false),
  ])
  return { notifications: (liste.data ?? []) as NotificationFormateur[], nonLues: compte.count ?? 0 }
}
