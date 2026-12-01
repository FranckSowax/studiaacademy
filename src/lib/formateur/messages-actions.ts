'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { lireAccesFormateur } from './acces'
import { compterNonLusDuFil } from './messages'
import { doitPrevenirEquipe, FICHE_INACTIVE, SANS_COMPTE, validerCorps, type AuteurMessage } from './messages-regles'
import { notifierCollaborateur } from './notifications'
import { notificationMessage } from './notifications-regles'
import { compteDuFormateur, lireFicheFormateur, messageErreur } from './remuneration'

/**
 * Messagerie entre un formateur et l'administration. Côté formateur, le fil
 * est TOUJOURS celui de la fiche lue par `lireAccesFormateur()` : aucun
 * identifiant de fil n'est accepté du navigateur. Côté admin, chaque action
 * commence par requireAdmin().
 */

type Resultat = { ok: true } | { ok: false; error: string }
type Admin = ReturnType<typeof createAdminClient>

const TABLE = 'formateur_messages'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFUS_FORMATEUR: Resultat = { ok: false, error: 'Cet espace est réservé aux formateurs désignés.' }
const TROP_DE_MESSAGES: Resultat = { ok: false, error: 'Vous avez envoyé beaucoup de messages en peu de temps. Réessayez dans un moment.' }

async function inserer(admin: Admin, collaboratorId: string, auteur: AuteurMessage, userId: string, corps: string): Promise<Resultat> {
  const { error } = await admin.from(TABLE).insert({ collaborator_id: collaboratorId, auteur, auteur_user_id: userId, corps })
  if (!error) return { ok: true }
  console.error(`[messages-formateur] envoi impossible: ${error.code ?? ''}`)
  return { ok: false, error: messageErreur(error.code) }
}

function revalider(collaboratorId: string) {
  revalidatePath('/professeur', 'layout')
  revalidatePath('/admin', 'layout')
  revalidatePath(`/admin/formateurs/${collaboratorId}`)
}

/**
 * Prévient l'équipe par WhatsApp, au premier message non lu d'un fil seulement.
 * Ne lève jamais : un WhatsApp perdu n'empêche pas l'envoi du message.
 */
async function prevenirEquipe(nonLusAvant: number | null, nom: string): Promise<void> {
  const telephone = process.env.STUDIA_TEAM_PHONE
  if (!telephone || nonLusAvant === null || !doitPrevenirEquipe(nonLusAvant)) return
  await sendWhatsApp(telephone, `Nouveau message de ${nom} dans l'espace formateur`).catch(() => false)
}

/**
 * Le formateur connecté écrit à l'administration.
 *
 * @example
 * const r = await envoyerMessageFormateur('Bonjour, une question sur ma session.')
 */
export async function envoyerMessageFormateur(corpsSaisi: string): Promise<Resultat> {
  const acces = await lireAccesFormateur()
  if (!acces?.formateur || !acces.fiche) return REFUS_FORMATEUR
  const corps = validerCorps(corpsSaisi)
  if (!corps.ok) return corps
  if (!(await consumeRateLimit(`formateur-message:${acces.userId}`, RATE_LIMITS.formateurMessagePerAuthor))) return TROP_DE_MESSAGES

  const admin = createAdminClient()
  const { collaboratorId, nom } = acces.fiche
  // WHY: compté AVANT l'envoi — l'équipe n'est prévenue que si rien n'attendait déjà.
  const nonLusAvant = await compterNonLusDuFil(admin, collaboratorId, 'admin')
  const envoi = await inserer(admin, collaboratorId, 'formateur', acces.userId, corps.corps)
  if (!envoi.ok) return envoi
  await prevenirEquipe(nonLusAvant, nom)
  revalider(collaboratorId)
  return { ok: true }
}

/**
 * Un admin écrit à un formateur. Refusé si la fiche est désactivée ou n'a pas de compte.
 *
 * @example
 * const r = await envoyerMessageAdmin(collaboratorId, 'Votre paiement est parti.')
 */
export async function envoyerMessageAdmin(collaboratorId: string, corpsSaisi: string): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!UUID.test(collaboratorId)) return { ok: false, error: 'Formateur introuvable.' }
  const corps = validerCorps(corpsSaisi)
  if (!corps.ok) return corps
  if (!(await consumeRateLimit(`formateur-message:${userId}`, RATE_LIMITS.formateurMessagePerAuthor))) return TROP_DE_MESSAGES

  const admin = createAdminClient()
  const { fiche, erreur } = await lireFicheFormateur(admin, collaboratorId)
  if (erreur) return { ok: false, error: erreur }
  if (!fiche) return { ok: false, error: 'Formateur introuvable.' }
  if (!fiche.actif) return { ok: false, error: FICHE_INACTIVE }
  if (!(await compteDuFormateur(admin, fiche))) return { ok: false, error: SANS_COMPTE }

  const envoi = await inserer(admin, collaboratorId, 'admin', userId, corps.corps)
  if (!envoi.ok) return envoi
  // Une seule notification « Nouveau message » non lue à la fois.
  await notifierCollaborateur(admin, collaboratorId, notificationMessage(), { nonLueUnique: true }).catch(() => false)
  revalider(collaboratorId)
  return { ok: true }
}

async function marquerLus(admin: Admin, collaboratorId: string, auteur: AuteurMessage): Promise<void> {
  const { error } = await admin
    .from(TABLE)
    .update({ lu_le: new Date().toISOString() })
    .eq('collaborator_id', collaboratorId)
    .eq('auteur', auteur)
    .is('lu_le', null)
  if (error) console.error(`[messages-formateur] marquage impossible: ${error.code ?? ''}`)
}

/**
 * Notifications « Nouveau message » non lues du compte : lues.
 * WHY: tant qu'une notification de ce lien reste non lue, `nonLueUnique`
 * bloque les suivantes et la pastille reste affichée alors que le fil est lu.
 */
async function marquerNotificationsMessagesLues(admin: Admin, userId: string): Promise<void> {
  const { error } = await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('link', notificationMessage().link)
    .eq('is_read', false)
  if (error) console.error(`[messages-formateur] marquage des notifications impossible: ${error.code ?? ''}`)
}

/**
 * Le formateur connecté a ouvert son fil : les messages de l'administration
 * et ses notifications « Nouveau message » sont lus.
 */
export async function marquerMessagesLusFormateur(): Promise<void> {
  const acces = await lireAccesFormateur()
  if (!acces?.formateur || !acces.fiche) return
  const admin = createAdminClient()
  await Promise.all([marquerLus(admin, acces.fiche.collaboratorId, 'admin'), marquerNotificationsMessagesLues(admin, acces.userId)])
  revalidatePath('/professeur', 'layout')
}

/** Un admin a ouvert la fiche : les messages du formateur sont lus. */
export async function marquerMessagesLusAdmin(collaboratorId: string): Promise<void> {
  await requireAdmin()
  if (!UUID.test(collaboratorId)) return
  await marquerLus(createAdminClient(), collaboratorId, 'formateur')
  revalidatePath('/admin', 'layout')
}
