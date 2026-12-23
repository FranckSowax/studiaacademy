'use server'

import { revalidatePath } from 'next/cache'
import { NOTE_COURRIER } from '@/lib/admin/taches'
import { requireAdmin } from '@/lib/auth/require-admin'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { ETAPES, type Etape } from './regles'
import { desinscrire, envoyerAction, suivreProspect } from './service'

/**
 * Gestes de l'équipe sur la prospection (page Prospection et dossier d'une entreprise).
 * Chaque action commence par requireAdmin().
 */

type Resultat = { ok: true } | { ok: false; error: string }
const INVALIDE: Resultat = { ok: false, error: 'Demande invalide.' }
const IMPOSSIBLE: Resultat = { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }

function revalider(companyId?: string) {
  revalidatePath('/admin/entreprise/prospection')
  if (companyId) revalidatePath(`/admin/entreprise/${companyId}`)
}

async function entrepriseDe(admin: ReturnType<typeof createAdminClient>, actionId: string): Promise<string | undefined> {
  const { data } = await admin.from('prospection_actions').select('company_id').eq('id', actionId).maybeSingle()
  return (data as { company_id: string } | null)?.company_id
}

/** Corrige l'objet ou le texte d'un message encore en attente. */
export async function modifierMessage(actionId: string, objet: string, contenu: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(actionId) || !contenu.trim() || contenu.length > 3000 || objet.length > 160) return INVALIDE
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('prospection_actions')
    .update({ objet: objet.trim() || null, contenu: contenu.trim() })
    .eq('id', actionId)
    .in('statut', ['a_valider', 'echec'])
    .select('company_id')
  if (error || !data?.length) return IMPOSSIBLE
  revalider((data[0] as { company_id: string }).company_id)
  return { ok: true }
}

/** Envoie tout de suite un message email ou WhatsApp (hors heures et délai compris, plafond respecté). */
export async function envoyerMessage(actionId: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(actionId)) return INVALIDE
  const admin = createAdminClient()
  const r = await envoyerAction(admin, actionId, { force: true })
  revalider(await entrepriseDe(admin, actionId))
  return r
}

/** Message LinkedIn envoyé à la main par l'équipe : il passe « envoyé ». */
export async function marquerEnvoye(actionId: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(actionId)) return INVALIDE
  const admin = createAdminClient()
  const quand = new Date().toISOString()
  const { data, error } = await admin
    .from('prospection_actions')
    .update({ statut: 'envoye', envoye_le: quand, erreur: null })
    .eq('id', actionId)
    .eq('canal', 'linkedin')
    .in('statut', ['a_valider', 'echec'])
    .select('company_id')
  if (error || !data?.length) return IMPOSSIBLE
  const companyId = (data[0] as { company_id: string }).company_id
  await admin
    .from('company_profiles')
    .update({ prospection_etape: 'contacte', prospection_maj_le: quand })
    .eq('id', companyId)
    .eq('prospection_etape', 'identifie')
  revalider(companyId)
  return { ok: true }
}

/** Retire un message de la file sans l'envoyer. */
export async function annulerMessage(actionId: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(actionId)) return INVALIDE
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('prospection_actions')
    .update({ statut: 'annule' })
    .eq('id', actionId)
    .in('statut', ['a_valider', 'echec'])
    .select('company_id')
  if (error || !data?.length) return IMPOSSIBLE
  revalider((data[0] as { company_id: string }).company_id)
  return { ok: true }
}

/** Change l'étape d'une entreprise prospectée (tracée dans le suivi). */
export async function changerEtape(companyId: string, etape: Etape): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!estUuid(companyId) || !ETAPES.includes(etape)) return INVALIDE
  const r = await suivreProspect(createAdminClient(), companyId, { etape }, { type: 'equipe', id: userId })
  revalider(companyId)
  return r.ok ? { ok: true } : { ok: false, error: r.error }
}

/** Ajoute une note au suivi d'une entreprise prospectée. */
export async function ajouterNote(companyId: string, note: string): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!estUuid(companyId) || !note.trim()) return INVALIDE
  const r = await suivreProspect(createAdminClient(), companyId, { note }, { type: 'equipe', id: userId })
  revalider(companyId)
  return r.ok ? { ok: true } : { ok: false, error: r.error }
}

/** Courrier papier déposé : la note datée au suivi le retire du tableau de bord. */
export async function marquerCourrierDepose(companyId: string): Promise<Resultat> {
  const r = await ajouterNote(companyId, NOTE_COURRIER)
  if (r.ok) revalidatePath('/admin')
  return r
}

/** Désinscrit un contact (réponse « STOP », demande orale) : ses messages en attente sont annulés. */
export async function desinscrireContact(contactId: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(contactId)) return INVALIDE
  const admin = createAdminClient()
  const { data } = await admin.from('prospect_contacts').select('company_id').eq('id', contactId).maybeSingle()
  if (!(await desinscrire(admin, contactId))) return IMPOSSIBLE
  revalider((data as { company_id: string } | null)?.company_id)
  return { ok: true }
}
