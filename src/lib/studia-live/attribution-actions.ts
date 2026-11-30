'use server'

// ============================================
// Action admin : attribuer une session Studia Live à un formateur
// ============================================
// 1. rôle admin effectif ; 2. fiche du formateur relue en base ; 3. appel
// signé à Studia Live ; 4. enregistrement local seulement si Studia Live
// confirme ; 5. e-mails. L'adresse envoyée ne vient jamais du navigateur.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifierCollaborateur } from '@/lib/formateur/notifications'
import { destinatairesAttribution, notificationAttribuee, notificationRetiree } from '@/lib/formateur/notifications-regles'
import { attribuerSessionLive, listerToutesSessionsLive } from './attribution-api'
import { motifNonAttribuable, peutAttribuer, prenomDe } from './attribution-regles'
import { enregistrerAttribution, lireFormateurs } from './attributions'

type Echec = { ok: false; error: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const dateFr = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'date à préciser'

/**
 * Donne la main sur une session en préparation à un formateur désigné.
 * `avertissement` signale ce qui n'a pas abouti alors que l'attribution est faite.
 *
 * @example
 * await attribuerSession(sessionId, collaboratorId)
 */
export async function attribuerSession(
  sessionId: string,
  collaboratorId: string,
): Promise<{ ok: true; formateur: string; avertissement: string | null } | Echec> {
  const { userId } = await requireAdmin()
  if (!UUID.test(sessionId) || !UUID.test(collaboratorId)) return { ok: false, error: 'Session ou formateur introuvable.' }

  const admin = createAdminClient()
  const formateur = (await lireFormateurs(admin)).find((f) => f.id === collaboratorId)
  if (!formateur) return { ok: false, error: 'Ce collaborateur n’est pas un formateur actif.' }
  const motif = motifNonAttribuable(formateur)
  if (motif) return { ok: false, error: motif }

  // La session est relue dans Studia Live : titre, date et état ne viennent pas du navigateur.
  const liste = await listerToutesSessionsLive()
  if (!liste.ok) return { ok: false, error: liste.message }
  const session = liste.data.find((s) => s.id === sessionId)
  if (!session) return { ok: false, error: 'Session introuvable dans Studia Live. Actualisez la page.' }
  if (!peutAttribuer(session.statut)) return { ok: false, error: 'Cette session a déjà démarré : son animateur ne peut plus changer.' }

  const email = (formateur.email as string).trim().toLowerCase()
  const r = await attribuerSessionLive(sessionId, { email, prenom: prenomDe(formateur.nom) })
  if (!r.ok) return { ok: false, error: r.message }

  // WHY: si Studia Live confirme une autre adresse, on n'enregistre pas un état faux.
  if (r.data.email?.trim().toLowerCase() !== email) {
    return { ok: false, error: 'Studia Live a confirmé un autre animateur que celui demandé. Actualisez la page.' }
  }

  const avertissements: string[] = []
  // WHY: l'ancien formateur local est lu AVANT l'écrasement de la ligne, pour pouvoir le prévenir du retrait.
  const { data: precedente } = await admin
    .from('live_sessions_attributions')
    .select('collaborator_id')
    .eq('live_session_id', sessionId)
    .maybeSingle()
  const ancienCollaborateur = (precedente?.collaborator_id as string | undefined) ?? null
  const enregistree = await enregistrerAttribution(admin, { ...session, formateur: r.data }, collaboratorId, userId)
  if (!enregistree) {
    avertissements.push('La session est bien confiée au formateur dans Studia Live, mais Academy n’a pas pu l’enregistrer : relancez l’attribution.')
  } else {
    // Notifications internes : seulement si l'enregistrement local a réussi, et sans jamais faire échouer l'action.
    const notifiee = { id: session.id, titre: session.titre, date: session.date_formation, code: session.code }
    const aPrevenir = destinatairesAttribution(ancienCollaborateur, collaboratorId)
    if (aPrevenir.nouveau) await notifierCollaborateur(admin, collaboratorId, notificationAttribuee(notifiee))
    if (aPrevenir.ancien) await notifierCollaborateur(admin, aPrevenir.ancien, notificationRetiree(notifiee))
  }

  // E-mails : au nouveau formateur, et à l'ancien s'il était connu et différent.
  if (isEmailConfigured()) {
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
    const recu = await sendEmail({
      to: email,
      subject: `Une session vous est attribuée : ${session.titre}`,
      text: `Bonjour ${prenomDe(formateur.nom)},\n\nLa session « ${session.titre} » (${dateFr(session.date_formation)}, code ${session.code}) vous est attribuée.\nVous la retrouvez dans votre espace formateur : ${base}/professeur\n\n— Studia Academy`,
    })
    if (!recu) avertissements.push('L’e-mail au formateur n’est pas parti : prévenez-le vous-même.')
    const ancien = session.formateur?.email?.trim().toLowerCase()
    if (ancien && ancien !== email) {
      const prevenu = await sendEmail({
        to: ancien,
        subject: `Session réattribuée : ${session.titre}`,
        text: `Bonjour,\n\nLa session « ${session.titre} » (${dateFr(session.date_formation)}, code ${session.code}) est maintenant confiée à un autre formateur. Elle n’apparaît plus dans votre tableau de bord Studia Live.\n\n— Studia Academy`,
      })
      if (!prevenu) avertissements.push('L’e-mail à l’ancien formateur n’est pas parti.')
    }
  } else {
    avertissements.push('L’envoi d’e-mails n’est pas configuré : prévenez le formateur vous-même.')
  }

  revalidatePath('/admin/studia-live/attribution')
  revalidatePath('/professeur')
  return { ok: true, formateur: formateur.nom, avertissement: avertissements.join(' ') || null }
}
