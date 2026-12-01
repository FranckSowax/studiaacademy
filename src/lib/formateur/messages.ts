// ============================================
// Messagerie formateur ↔ administration — lectures serveur (service_role)
// ============================================
// L'appelant a vérifié les droits ; côté formateur, l'identifiant de fiche
// vient de `lireAccesFormateur()`, jamais du navigateur.

import { createAdminClient } from '@/lib/supabase/admin'
import type { FicheDuFormateur } from './acces'
import type { AuteurMessage, MessageFil } from './messages-regles'
import { messageErreur } from './remuneration'

type Admin = ReturnType<typeof createAdminClient>

const TABLE = 'formateur_messages'
/** Derniers messages affichés d'un fil. */
const MAX_MESSAGES = 300

const autre = (lecteur: AuteurMessage): AuteurMessage => (lecteur === 'admin' ? 'formateur' : 'admin')

/**
 * Le fil d'une fiche, du plus ancien au plus récent (les 300 derniers).
 *
 * @example
 * const { messages, erreur } = await lireFil(createAdminClient(), acces.fiche.collaboratorId)
 */
export async function lireFil(admin: Admin, collaboratorId: string): Promise<{ messages: MessageFil[]; erreur: string | null }> {
  const { data, error } = await admin
    .from(TABLE)
    .select('id, auteur, corps, lu_le, created_at')
    .eq('collaborator_id', collaboratorId)
    .order('created_at', { ascending: false })
    .limit(MAX_MESSAGES)
  if (error) return { messages: [], erreur: messageErreur(error.code) }
  const lignes = (data ?? []) as { id: string; auteur: AuteurMessage; corps: string; lu_le: string | null; created_at: string }[]
  return {
    messages: lignes.reverse().map((m) => ({ id: m.id, auteur: m.auteur, corps: m.corps, luLe: m.lu_le, createdAt: m.created_at })),
    erreur: null,
  }
}

/**
 * Fil du formateur connecté : la fiche vient de `lireAccesFormateur()`.
 *
 * @example
 * const { messages, erreur } = await lireMonFil(acces.fiche)
 */
export async function lireMonFil(fiche: FicheDuFormateur): Promise<{ messages: MessageFil[]; erreur: string | null }> {
  return lireFil(createAdminClient(), fiche.collaboratorId)
}

/**
 * Messages non lus d'un fil pour ce lecteur (écrits par l'autre partie), ou
 * null si la lecture échoue.
 */
export async function compterNonLusDuFil(admin: Admin, collaboratorId: string, lecteur: AuteurMessage): Promise<number | null> {
  const { count, error } = await admin
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('collaborator_id', collaboratorId)
    .eq('auteur', autre(lecteur))
    .is('lu_le', null)
  return error ? null : (count ?? 0)
}

/**
 * Compteur du menu formateur. 0 si la table manque : le menu ne doit pas
 * casser l'espace avant la migration.
 */
export async function nonLusPourFormateur(collaboratorId: string): Promise<number> {
  return (await compterNonLusDuFil(createAdminClient(), collaboratorId, 'formateur')) ?? 0
}

/**
 * Compteur du menu admin : tous les messages de formateurs non lus. 0 si la
 * table manque ou ne répond pas.
 */
export async function totalNonLusAdmin(): Promise<number> {
  const { count, error } = await createAdminClient()
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('auteur', 'formateur')
    .is('lu_le', null)
  return error ? 0 : (count ?? 0)
}

/** Messages de formateurs non lus, par fiche (liste admin). */
export async function lireNonLusParFormateur(admin: Admin): Promise<{ comptes: Map<string, number>; erreur: string | null }> {
  const { data, error } = await admin.from(TABLE).select('collaborator_id').eq('auteur', 'formateur').is('lu_le', null)
  if (error) return { comptes: new Map(), erreur: messageErreur(error.code) }
  const comptes = new Map<string, number>()
  for (const m of (data ?? []) as { collaborator_id: string }[]) comptes.set(m.collaborator_id, (comptes.get(m.collaborator_id) ?? 0) + 1)
  return { comptes, erreur: null }
}
