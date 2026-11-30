// ============================================
// Attributions de sessions Studia Live — table locale (serveur uniquement)
// ============================================
// live_sessions_attributions : qui a reçu quelle session, attribuée par qui et
// quand. Lue et écrite avec le service_role ; l'appelant vérifie les droits.

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { FormateurAttribuable, SessionAttribuable, StatutSessionLive } from './attribution-regles'
import { TABLE_ABSENTE } from './suivi'

type Admin = ReturnType<typeof createAdminClient>
const TABLE = 'live_sessions_attributions'

export const MIGRATION_ATTRIBUTIONS =
  'Appliquez la migration 20261215120000_live_sessions_attributions.sql pour activer l’attribution.'

export interface Attribution {
  live_session_id: string
  code: string
  titre: string
  formation_label: string | null
  date_formation: string | null
  statut_live: StatutSessionLive
  collaborator_id: string
  attribue_le: string
}

const COLONNES = 'live_session_id, code, titre, formation_label, date_formation, statut_live, collaborator_id, attribue_le'

/** Collaborateurs actifs au rôle « formateur », par ordre alphabétique. */
export async function lireFormateurs(admin: Admin): Promise<FormateurAttribuable[]> {
  const { data } = await admin
    .from('collaborators')
    .select('id, full_name, email')
    .eq('role', 'formateur')
    .eq('is_active', true)
    .order('full_name')
  return (data ?? []).map((c) => ({ id: c.id as string, nom: c.full_name as string, email: (c.email as string | null) ?? null }))
}

/** Toutes les attributions. `erreur` est renseignée si la table manque. */
export async function lireAttributions(admin: Admin): Promise<{ attributions: Attribution[]; erreur: string | null }> {
  const { data, error } = await admin.from(TABLE).select(COLONNES)
  if (error) return { attributions: [], erreur: TABLE_ABSENTE.has(error.code) ? MIGRATION_ATTRIBUTIONS : 'Lecture des attributions impossible.' }
  return { attributions: (data ?? []) as unknown as Attribution[], erreur: null }
}

/**
 * Enregistre (ou remplace) l'attribution d'une session, une fois confirmée
 * par Studia Live.
 */
export async function enregistrerAttribution(
  admin: Admin,
  session: SessionAttribuable,
  collaboratorId: string,
  adminId: string,
): Promise<boolean> {
  const { error } = await admin.from(TABLE).upsert(
    {
      live_session_id: session.id,
      code: session.code,
      titre: session.titre,
      formation_label: session.formation_label,
      date_formation: session.date_formation,
      statut_live: session.statut,
      collaborator_id: collaboratorId,
      attribue_par: adminId,
      attribue_le: new Date().toISOString(),
    },
    { onConflict: 'live_session_id' },
  )
  if (error) console.error(`[attribution] enregistrement impossible: ${error.code ?? ''}`)
  return !error
}

/**
 * Rafraîchit la copie d'affichage des sessions déjà attribuées, d'après la
 * liste reçue de Studia Live (titre, date, état). Ne change jamais le
 * formateur enregistré.
 */
export async function rafraichirAttributions(
  admin: Admin,
  attributions: Attribution[],
  sessions: SessionAttribuable[],
): Promise<void> {
  const parId = new Map(sessions.map((s) => [s.id, s]))
  for (const a of attributions) {
    const s = parId.get(a.live_session_id)
    if (!s) continue
    if (
      s.titre === a.titre &&
      s.date_formation === a.date_formation &&
      s.statut === a.statut_live &&
      s.code === a.code &&
      s.formation_label === a.formation_label
    )
      continue
    await admin
      .from(TABLE)
      .update({ code: s.code, titre: s.titre, formation_label: s.formation_label, date_formation: s.date_formation, statut_live: s.statut })
      .eq('live_session_id', a.live_session_id)
  }
}

/**
 * Sessions attribuées au compte connecté, s'il est un formateur désigné.
 * La fiche liée au compte l'emporte ; sinon celle de son e-mail confirmé,
 * encore libre (même règle que l'entrée dans Studia Live).
 *
 * @example
 * const sessions = await lireMesSessions()
 */
export async function lireMesSessions(): Promise<Attribution[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const fiche = async (): Promise<string | null> => {
    const liee = await admin
      .from('collaborators')
      .select('id, role, is_active')
      .eq('user_id', user.id)
      .maybeSingle()
    // WHY: comme `ficheFormateur`, une fiche liée au compte l'emporte, même
    // inactive ou d'un autre rôle : on ne retombe pas alors sur l'e-mail.
    if (liee.data) return liee.data.role === 'formateur' && liee.data.is_active === true ? (liee.data.id as string) : null
    const email = user.email?.trim().toLowerCase()
    if (!email || !user.email_confirmed_at) return null
    const parEmail = await admin
      .from('collaborators')
      .select('id')
      .eq('email', email)
      .is('user_id', null)
      .eq('role', 'formateur')
      .eq('is_active', true)
      .maybeSingle()
    return (parEmail.data?.id as string | undefined) ?? null
  }

  const collaboratorId = await fiche()
  if (!collaboratorId) return []
  const { data } = await admin
    .from(TABLE)
    .select(COLONNES)
    .eq('collaborator_id', collaboratorId)
    .order('date_formation', { ascending: true, nullsFirst: false })
  return (data ?? []) as unknown as Attribution[]
}
