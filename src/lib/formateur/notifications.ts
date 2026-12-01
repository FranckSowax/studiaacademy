// ============================================
// Notifications du formateur — création et lecture (serveur uniquement)
// ============================================
// Table `notifications` existante. La création pour un autre compte passe par
// le service_role ; la lecture et le marquage par le compte lui-même (RLS).

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import { echapperMotifIlike, estAnimeePar } from './sessions-regles'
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
async function compteDe(admin: Admin, collaboratorId: string, memo?: Map<string, string | null>): Promise<string | null> {
  if (memo?.has(collaboratorId)) return memo.get(collaboratorId) ?? null
  const { data } = await admin.from('collaborators').select('user_id, email').eq('id', collaboratorId).maybeSingle()
  const userId = data ? await compteDeFiche(admin, data) : null
  memo?.set(collaboratorId, userId)
  return userId
}

/**
 * Compte d'une fiche collaborateur : le compte lié, sinon le profil dont
 * l'adresse est celle de la fiche.
 * WHY: `collaborators.user_id` n'est posé que par la connexion par code
 * équipe ; un formateur qui se connecte normalement est relié à sa fiche par
 * son e-mail (comme `lireAccesFormateur`) et n'aurait jamais de notification.
 * Plusieurs profils pour la même adresse : ambigu, on ne notifie personne.
 */
export async function compteDeFiche(admin: Admin, fiche: { user_id?: unknown; email?: unknown }): Promise<string | null> {
  if (typeof fiche.user_id === 'string' && fiche.user_id) return fiche.user_id
  const email = typeof fiche.email === 'string' ? fiche.email.trim().toLowerCase() : ''
  if (!email) return null
  const { data } = await admin.from('profiles').select('id, email').ilike('email', echapperMotifIlike(email)).limit(5)
  const exacts = (data ?? []).filter((p) => typeof p.email === 'string' && p.email.trim().toLowerCase() === email)
  return exacts.length === 1 ? (exacts[0].id as string) : null
}

export interface OptionsNotification {
  /** Ne rien créer s'il existe déjà une notification de même titre et de même lien pour ce compte. */
  unique?: boolean
  /**
   * Ne rien créer s'il en existe déjà une NON LUE de même titre et de même lien.
   * WHY: « Nouveau message » revient à chaque message ; une seule pastille
   * suffit tant que le formateur n'a pas ouvert la précédente.
   */
  nonLueUnique?: boolean
}

/**
 * Crée une notification pour un compte (anti-doublon selon `options`).
 * Ne lève jamais : l'échec d'une notification ne doit pas faire échouer
 * l'action qui la déclenche. Retourne true si une notification a été créée.
 *
 * @example
 * await creerNotification(admin, userId, contenu, { nonLueUnique: true })
 */
export async function creerNotification(
  admin: Admin,
  userId: string,
  contenu: ContenuNotification,
  options: OptionsNotification = {},
): Promise<boolean> {
  try {
    if (options.unique || options.nonLueUnique) {
      let requete = admin
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .eq('title', contenu.title)
        .eq('link', contenu.link)
      if (!options.unique) requete = requete.eq('is_read', false)
      const { data } = await requete.limit(1)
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

/**
 * Notifie un collaborateur, s'il a un compte (sinon rien, sans erreur).
 * Ne lève jamais.
 *
 * @example
 * await notifierCollaborateur(admin, collaboratorId, contenu, { nonLueUnique: true })
 */
export async function notifierCollaborateur(
  admin: Admin,
  collaboratorId: string,
  contenu: ContenuNotification,
  options: OptionsNotification = {},
): Promise<boolean> {
  try {
    const userId = await compteDe(admin, collaboratorId)
    return userId ? await creerNotification(admin, userId, contenu, options) : false
  } catch {
    console.error('[notifications] destinataire introuvable')
    return false
  }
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
  // Un compte est résolu une seule fois par collaborateur et par exécution.
  const comptes = new Map<string, string | null>()

  // 1. Rappels : sessions attribuées dont la date est demain, pas encore clôturées.
  const { data: demain } = await admin
    .from('live_sessions_attributions')
    .select('live_session_id, code, titre, date_formation, collaborator_id')
    .eq('date_formation', demainDe(aujourdhui))
    .neq('statut_live', 'cloturee')
  for (const a of demain ?? []) {
    const userId = await compteDe(admin, a.collaborator_id as string, comptes)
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
    // Le client ne type pas l'alias de chemin JSON : cast local. Seule l'adresse de l'animateur est lue, pas tout `donnees`.
    .select('live_session_id, code, titre, date_formation, animateur:donnees->formateur->>email' as '*')
    .gte('date_formation', depuis)
    .is('supprimee_live_le', null)
    .not('donnees', 'is', null)
  if (suivi.error) {
    if (!TABLE_ABSENTE.has(suivi.error.code ?? '')) console.error(`[notifications] lecture du suivi impossible: ${suivi.error.code ?? ''}`)
    return bilan
  }
  const { data: formateurs } = await admin
    .from('collaborators')
    .select('id, user_id, email')
    .eq('role', 'formateur')
    .eq('is_active', true)
  for (const ligne of suivi.data ?? []) {
    const s = ligne as unknown as { live_session_id: string; code: string; titre: string; date_formation: string | null; animateur: string | null }
    const formateur = (formateurs ?? []).find((f) => estAnimeePar(s.animateur, (f.email as string | null) ?? null))
    if (!formateur) continue
    // WHY: le compte se résout par fiche (compte lié ou e-mail), pas seulement par `user_id`.
    let userId = comptes.get(formateur.id as string)
    if (userId === undefined) {
      userId = await compteDeFiche(admin, formateur)
      comptes.set(formateur.id as string, userId)
    }
    if (!userId) continue
    const contenu = notificationResultats({
      id: s.live_session_id,
      titre: s.titre,
      date: s.date_formation,
      code: s.code,
    })
    if (await creerNotification(admin, userId, contenu, { unique: true })) bilan.resultats += 1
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
