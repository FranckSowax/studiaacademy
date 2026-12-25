'use server'

import { revalidatePath } from 'next/cache'
import { NOTE_COURRIER } from '@/lib/admin/taches'
import { requireAdmin } from '@/lib/auth/require-admin'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAppConfig } from '@/lib/config/app-config'
import { sendEmail } from '@/lib/email/send'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { apercuEmailRh, lireVariablesRh, MODELE_RH, type VariablesRh } from './email-rh'
import { ETAPES, type Etape } from './regles'
import { desinscrire, envoyerAction, suivreProspect, validerAction } from './service'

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
  revalidatePath('/admin')
}

async function entrepriseDe(admin: ReturnType<typeof createAdminClient>, actionId: string): Promise<string | undefined> {
  const { data } = await admin.from('prospection_actions').select('company_id').eq('id', actionId).maybeSingle()
  return (data as { company_id: string } | null)?.company_id
}

/** Corrige l'objet ou le texte d'un message encore en attente. Une validation déjà donnée tombe : elle portait sur l'ancien texte. */
export async function modifierMessage(actionId: string, objet: string, contenu: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(actionId) || !contenu.trim() || contenu.length > 3000 || objet.length > 160) return INVALIDE
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('prospection_actions')
    .update({ objet: objet.trim() || null, contenu: contenu.trim(), valide_le: null, valide_par: null })
    .eq('id', actionId)
    // L'e-mail HTML se compose à partir de ses variables : il se corrige par modifierEmailRh.
    .is('modele', null)
    .in('statut', ['a_valider', 'echec'])
    .select('company_id')
  if (error || !data?.length) return IMPOSSIBLE
  revalider((data[0] as { company_id: string }).company_id)
  return { ok: true }
}

/** E-mail RH en attente, avec l'objet et l'accroche saisis ; null si la saisie ou la ligne ne convient pas. */
async function emailRhCorrige(
  admin: ReturnType<typeof createAdminClient>,
  actionId: string,
  objet: string,
  accroche: string,
): Promise<{ companyId: string; variables: VariablesRh; apercu: ReturnType<typeof apercuEmailRh> } | null> {
  if (!estUuid(actionId) || !objet.trim() || objet.length > 160 || !accroche.trim() || accroche.length > 600) return null
  const { data } = await admin
    .from('prospection_actions')
    .select('company_id, variables')
    .eq('id', actionId)
    .eq('modele', MODELE_RH)
    .in('statut', ['a_valider', 'echec'])
    .maybeSingle()
  const ligne = data as { company_id: string; variables: unknown } | null
  const lues = lireVariablesRh(ligne?.variables)
  if (!ligne || !lues) return null
  const variables = { ...lues, accroche: accroche.trim() }
  try {
    return { companyId: ligne.company_id, variables, apercu: apercuEmailRh(variables, objet) }
  } catch {
    return null
  }
}

/** Corrige l'objet et l'accroche d'un e-mail RH. Une validation déjà donnée tombe. */
export async function modifierEmailRh(actionId: string, objet: string, accroche: string): Promise<Resultat> {
  await requireAdmin()
  const admin = createAdminClient()
  const e = await emailRhCorrige(admin, actionId, objet, accroche)
  if (!e) return INVALIDE
  const { data, error } = await admin
    .from('prospection_actions')
    .update({ objet: e.apercu.sujet, contenu: e.apercu.texte, variables: e.variables, valide_le: null, valide_par: null })
    .eq('id', actionId)
    .in('statut', ['a_valider', 'echec'])
    .select('id')
  if (error || !data?.length) return IMPOSSIBLE
  revalider(e.companyId)
  return { ok: true }
}

/** Envoie l'e-mail RH tel qu'affiché à l'admin connecté, et à personne d'autre. Aucun lien réel n'est créé. */
export async function envoyerTestEmailRh(actionId: string, objet: string, accroche: string): Promise<Resultat> {
  const { userId } = await requireAdmin()
  const admin = createAdminClient()
  const e = await emailRhCorrige(admin, actionId, objet, accroche)
  if (!e) return INVALIDE
  const { data } = await admin.auth.admin.getUserById(userId)
  const adresse = data?.user?.email
  if (!adresse) return { ok: false, error: 'Votre compte n’a pas d’adresse e-mail.' }
  if (!(await consumeRateLimit(`prospection-test:${userId}`, RATE_LIMITS.testEmailProspectionPerUser))) return { ok: false, error: 'Trop de tests en une heure.' }
  const envoye = await sendEmail({
    to: adresse,
    subject: `[Test] ${e.apercu.sujet}`,
    text: e.apercu.texte,
    html: e.apercu.html,
    from: process.env.PROSPECTION_EMAIL_FROM || undefined,
    replyTo: process.env.PROSPECTION_REPLY_TO || undefined,
  })
  return envoye ? { ok: true } : { ok: false, error: `L’e-mail de test n’est pas parti. Vérifiez la configuration d’envoi de ${getAppConfig().brand.name}.` }
}

/** Le standard a confirmé le poste : l'e-mail peut être préparé. */
export async function confirmerPoste(contactId: string): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(contactId)) return INVALIDE
  const { data, error } = await createAdminClient()
    .from('prospect_contacts')
    .update({ poste_statut: 'confirme' })
    .eq('id', contactId)
    .eq('poste_statut', 'a_confirmer')
    .select('company_id')
  if (error || !data?.length) return IMPOSSIBLE
  revalider((data[0] as { company_id: string }).company_id)
  return { ok: true }
}

/** La personne n'est plus à ce poste : ses messages en attente sont annulés et plus rien ne lui est préparé. */
export async function signalerDepart(contactId: string): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!estUuid(contactId)) return INVALIDE
  const admin = createAdminClient()
  const { data, error } = await admin.from('prospect_contacts').update({ poste_statut: 'parti' }).eq('id', contactId).select('company_id, nom')
  if (error || !data?.length) return IMPOSSIBLE
  const { company_id: companyId, nom } = data[0] as { company_id: string; nom: string }
  const { error: e } = await admin
    .from('prospection_actions')
    .update({ statut: 'annule', erreur: 'A changé de poste.' })
    .eq('contact_id', contactId)
    .in('statut', ['a_valider', 'echec'])
  await suivreProspect(admin, companyId, { note: `${nom} a changé de poste.` }, { type: 'equipe', id: userId })
  revalider(companyId)
  return e ? IMPOSSIBLE : { ok: true }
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

/**
 * Valide un message verrouillé puis l'envoie. C'est le seul endroit qui écrit `valide_le` et `valide_par` :
 * l'API de l'agent n'y a pas accès. Si l'envoi est bloqué (plafond du jour), la validation reste acquise
 * et le message part au prochain passage.
 */
export async function validerEtEnvoyer(actionId: string): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!estUuid(actionId)) return INVALIDE
  const r = await validerAction(createAdminClient(), actionId, userId)
  if (!r.ok) return r
  return envoyerMessage(actionId)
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
