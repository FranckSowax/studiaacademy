// ============================================
// Rémunération des formateurs — lectures serveur (service_role)
// ============================================
// L'appelant a vérifié les droits : `lireAccesFormateur()` côté formateur
// (identifiant de fiche relu en base), `requireAdmin()` côté admin.

import { createAdminClient } from '@/lib/supabase/admin'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import type { FicheDuFormateur } from './acces'
import { compteDeFiche } from './notifications'
import {
  animateurDeSession,
  sessionsSansRemuneration,
  trierRemunerations,
  type FicheEmail,
  type LigneRemuneration,
  type SessionCloturee,
  type StatutRemuneration,
} from './remuneration-regles'

type Admin = ReturnType<typeof createAdminClient>

export const MIGRATION_LOT2 =
  'Appliquez la migration 20261219120000_formateur_remuneration_messages.sql pour activer cette page.'
export const INDISPONIBLE = 'Ces informations sont momentanément indisponibles. Réessayez dans un instant.'

/** Message à montrer quand une lecture ou une écriture échoue : migration manquante ou panne. */
export function messageErreur(code: string | undefined): string {
  return TABLE_ABSENTE.has(code ?? '') ? MIGRATION_LOT2 : INDISPONIBLE
}

/** Plafond de sessions clôturées lues pour proposer des rémunérations. */
const MAX_SESSIONS = 1000
const COLONNES = 'id, live_session_id, libelle, date_prestation, montant, statut, paye_le, reference_paiement, created_at'

interface LigneBase {
  id: string
  live_session_id: string | null
  libelle: string
  date_prestation: string | null
  montant: number
  statut: StatutRemuneration
  paye_le: string | null
  reference_paiement: string | null
  created_at: string
}

const versLigne = (l: LigneBase): LigneRemuneration => ({
  id: l.id,
  liveSessionId: l.live_session_id,
  libelle: l.libelle,
  datePrestation: l.date_prestation,
  montant: l.montant,
  statut: l.statut,
  payeLe: l.paye_le,
  referencePaiement: l.reference_paiement,
  createdAt: l.created_at,
})

/**
 * Toutes les lignes d'une fiche, annulées comprises, les plus récentes d'abord.
 * `erreur` est renseignée si la lecture échoue : jamais un faux zéro.
 *
 * @example
 * const { lignes, erreur } = await lireRemunerations(createAdminClient(), acces.fiche.collaboratorId)
 */
export async function lireRemunerations(admin: Admin, collaboratorId: string): Promise<{ lignes: LigneRemuneration[]; erreur: string | null }> {
  const { data, error } = await admin.from('formateur_remunerations').select(COLONNES).eq('collaborator_id', collaboratorId)
  if (error) return { lignes: [], erreur: messageErreur(error.code) }
  return { lignes: trierRemunerations(((data ?? []) as LigneBase[]).map(versLigne)), erreur: null }
}

/**
 * Lignes du formateur connecté : la fiche vient de `lireAccesFormateur()`.
 *
 * @example
 * const { lignes, erreur } = await lireMesRemunerations(acces.fiche)
 */
export async function lireMesRemunerations(fiche: FicheDuFormateur): Promise<{ lignes: LigneRemuneration[]; erreur: string | null }> {
  return lireRemunerations(createAdminClient(), fiche.collaboratorId)
}

export interface FicheFormateurAdmin {
  id: string
  nom: string
  email: string | null
  whatsapp: string | null
  actif: boolean
  userId: string | null
}

const COLONNES_FICHE = 'id, full_name, email, whatsapp_phone, is_active, user_id'

type LigneFiche = { id: string; full_name: string; email: string | null; whatsapp_phone: string | null; is_active: boolean; user_id: string | null }

const versFiche = (c: LigneFiche): FicheFormateurAdmin => ({
  id: c.id,
  nom: c.full_name,
  email: c.email ? c.email.trim().toLowerCase() : null,
  whatsapp: c.whatsapp_phone,
  actif: c.is_active === true,
  userId: c.user_id,
})

/** Fiches au rôle « formateur », actives d'abord puis par nom. */
export async function lireFichesFormateurs(admin: Admin): Promise<{ fiches: FicheFormateurAdmin[]; erreur: string | null }> {
  const { data, error } = await admin
    .from('collaborators')
    .select(COLONNES_FICHE)
    .eq('role', 'formateur')
    .order('is_active', { ascending: false })
    .order('full_name')
  if (error) return { fiches: [], erreur: INDISPONIBLE }
  return { fiches: ((data ?? []) as LigneFiche[]).map(versFiche), erreur: null }
}

/**
 * Une fiche au rôle « formateur ». `fiche` est null si elle n'existe pas ;
 * `erreur` est renseignée si la lecture échoue.
 * WHY: une panne ne doit pas se présenter comme « Formateur introuvable ».
 *
 * @example
 * const { fiche, erreur } = await lireFicheFormateur(admin, id)
 * if (erreur) return { ok: false, error: erreur }
 */
export async function lireFicheFormateur(admin: Admin, id: string): Promise<{ fiche: FicheFormateurAdmin | null; erreur: string | null }> {
  const { data, error } = await admin.from('collaborators').select(COLONNES_FICHE).eq('id', id).eq('role', 'formateur').maybeSingle()
  if (error) return { fiche: null, erreur: INDISPONIBLE }
  return { fiche: data ? versFiche(data as LigneFiche) : null, erreur: null }
}

/**
 * Compte relié à la fiche (compte lié ou profil de même adresse), ou null.
 * WHY: même règle que les notifications ; sans compte, le formateur ne
 * pourrait ni lire un message ni recevoir de notification.
 */
export async function compteDuFormateur(admin: Admin, fiche: FicheFormateurAdmin): Promise<string | null> {
  return compteDeFiche(admin, { user_id: fiche.userId, email: fiche.email })
}

/**
 * Sessions Studia Live clôturées (non supprimées), avec l'adresse de
 * l'animateur et la fiche à qui elles étaient attribuées. Sans table de
 * suivi (pas encore synchronisée), aucune session et pas d'erreur ; sans
 * table d'attributions, aucune attribution.
 * WHY: si l'une des deux lectures échoue pour une autre raison, on renvoie
 * l'état indisponible et aucune session — une liste sans attributions
 * fausserait les sessions animées et les rémunérations proposées.
 */
export async function lireSessionsCloturees(admin: Admin): Promise<{ sessions: SessionCloturee[]; erreur: string | null }> {
  const [suivi, attributions] = await Promise.all([
    admin
      .from('live_sessions_suivi')
      // Le client ne type pas l'alias de chemin JSON : cast local. Seule l'adresse de l'animateur est lue.
      .select('live_session_id, titre, date_formation, animateur:donnees->formateur->>email' as '*')
      .is('supprimee_live_le', null)
      .order('date_formation', { ascending: false, nullsFirst: false })
      .limit(MAX_SESSIONS),
    admin.from('live_sessions_attributions').select('live_session_id, collaborator_id'),
  ])
  if (suivi.error) return { sessions: [], erreur: TABLE_ABSENTE.has(suivi.error.code ?? '') ? null : INDISPONIBLE }
  if (attributions.error && !TABLE_ABSENTE.has(attributions.error.code ?? '')) return { sessions: [], erreur: INDISPONIBLE }
  const attribueA = new Map(
    ((attributions.data ?? []) as { live_session_id: string; collaborator_id: string }[]).map((a) => [a.live_session_id, a.collaborator_id]),
  )
  const lignes = (suivi.data ?? []) as unknown as { live_session_id: string; titre: string; date_formation: string | null; animateur: string | null }[]
  return {
    sessions: lignes.map((s) => ({
      id: s.live_session_id,
      titre: s.titre,
      date: s.date_formation,
      emailAnimateur: s.animateur,
      attribueA: attribueA.get(s.live_session_id) ?? null,
    })),
    erreur: null,
  }
}

/** Sessions déjà couvertes par une ligne active (non annulée). */
async function sessionsRemunerees(admin: Admin): Promise<{ ids: Set<string>; erreur: string | null }> {
  const { data, error } = await admin
    .from('formateur_remunerations')
    .select('live_session_id')
    .not('live_session_id', 'is', null)
    .neq('statut', 'annule')
  if (error) return { ids: new Set(), erreur: messageErreur(error.code) }
  return { ids: new Set(((data ?? []) as { live_session_id: string }[]).map((l) => l.live_session_id)), erreur: null }
}

/**
 * Sessions clôturées animées par cette fiche qui n'ont pas encore de rémunération.
 *
 * @example
 * const { sessions } = await lireSessionsARemunerer(admin, fiche.id, fiches)
 */
export async function lireSessionsARemunerer(
  admin: Admin,
  collaboratorId: string,
  fiches: FicheEmail[],
): Promise<{ sessions: SessionCloturee[]; erreur: string | null }> {
  const [cloturees, remunerees] = await Promise.all([lireSessionsCloturees(admin), sessionsRemunerees(admin)])
  const erreur = remunerees.erreur ?? cloturees.erreur
  if (erreur) return { sessions: [], erreur }
  return { sessions: sessionsSansRemuneration(cloturees.sessions, remunerees.ids, collaboratorId, fiches), erreur: null }
}

/** Nombre de sessions clôturées animées par chaque fiche. */
export function compterSessionsAnimees(sessions: SessionCloturee[], fiches: FicheEmail[]): Map<string, number> {
  const comptes = new Map<string, number>()
  for (const s of sessions) {
    const id = animateurDeSession(s, fiches)
    if (id) comptes.set(id, (comptes.get(id) ?? 0) + 1)
  }
  return comptes
}

/** Montant à payer par fiche (lignes « à payer » seulement). */
export async function lireAPayerParFormateur(admin: Admin): Promise<{ montants: Map<string, number>; erreur: string | null }> {
  const { data, error } = await admin.from('formateur_remunerations').select('collaborator_id, montant').eq('statut', 'a_payer')
  if (error) return { montants: new Map(), erreur: messageErreur(error.code) }
  const montants = new Map<string, number>()
  for (const l of (data ?? []) as { collaborator_id: string; montant: number }[]) {
    montants.set(l.collaborator_id, (montants.get(l.collaborator_id) ?? 0) + l.montant)
  }
  return { montants, erreur: null }
}
