'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { LECTURE_IMPOSSIBLE, LectureRelanceImpossible, lireContexteEnvoi, type ContexteEnvoi } from './relance-acces'
import { composerEmailRelance } from './relance-email'
import { DESTINATAIRES_MAX, lireRelanceInput, peutEnvoyer } from './relance-regles'
import { espaceDeLEntreprise } from './ressources-acces'

/**
 * Envoi d'une relance après formation, par l'admin. Chaque destinataire
 * reçoit un lien personnel ; seule l'empreinte du jeton est conservée.
 * Aucune adresse n'est journalisée.
 */

type Echec = { ok: false; error: string }

const site = () => process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') || 'https://www.studia.academy'

export async function envoyerRelance(
  entrepriseId: string,
  espaceId: string,
  saisie: unknown,
  confirme: boolean,
): Promise<{ ok: true; envoyes: number; refuses: number } | Echec> {
  const { userId } = await requireAdmin()
  const lu = lireRelanceInput(saisie)
  if (!lu.ok) return lu
  if (confirme !== true) return { ok: false, error: 'Confirmez la relance avant l’envoi.' }
  if (!isEmailConfigured()) return { ok: false, error: 'L’envoi d’e-mails n’est pas configuré (RESEND_API_KEY, EMAIL_FROM).' }

  const admin = createAdminClient()
  const espace = await espaceDeLEntreprise(admin, entrepriseId, espaceId)
  if (!espace) return { ok: false, error: 'Espace introuvable pour cette entreprise.' }
  if (!espace.publie) return { ok: false, error: 'Publiez l’espace de ressources avant de relancer.' }

  let contexte: ContexteEnvoi
  try {
    contexte = await lireContexteEnvoi(admin, espace)
  } catch (e) {
    if (!(e instanceof LectureRelanceImpossible)) throw e
    console.error(e.message)
    return { ok: false, error: LECTURE_IMPOSSIBLE }
  }
  const permis = peutEnvoyer(contexte.datesEnvois, Date.now())
  if (!permis.ok) return permis
  const destinataires = contexte.decompte.destinataires
  if (destinataires.length === 0) return { ok: false, error: 'Aucun participant à relancer : pas d’e-mail, déjà répondu ou désinscrit.' }
  if (destinataires.length > DESTINATAIRES_MAX) return { ok: false, error: `Une relance porte sur ${DESTINATAIRES_MAX} participants au plus.` }

  const relance = await admin
    .from('formation_relances')
    // rang unique par espace : de deux envois simultanés, un seul passe.
    .insert({ espace_id: espaceId, rang: contexte.envois.length + 1, ...lu.valeurs, par: userId, created_at: new Date().toISOString() })
    .select('id')
    .single()
  if (relance.error?.code === '23505') {
    return { ok: false, error: 'Une relance vient d’être envoyée pour cette formation. Rechargez la page.' }
  }
  if (relance.error || !relance.data) {
    console.error(`[relances] relance non créée (${relance.error?.code})`)
    return { ok: false, error: 'Enregistrement impossible. Vérifiez que la migration 20261226120000_formation_relances.sql est appliquée.' }
  }
  const relanceId = (relance.data as { id: string }).id

  // Les lignes sont créées AVANT l'envoi : un arrêt en cours de route ne laisse
  // aucun lien envoyé sans sa ligne.
  const prepares = destinataires.map((d) => ({ ...d, jeton: genererJeton() }))
  const creation = await admin.from('formation_relance_destinataires').insert(
    prepares.map((d) => ({
      relance_id: relanceId, participant_cle: d.cle, prenom: d.prenom, email: d.email, jeton_empreinte: empreinteJeton(d.jeton),
      envoye: false, created_at: new Date().toISOString(),
    })),
  )
  if (creation.error) {
    console.error(`[relances] destinataires non créés (${creation.error.code})`)
    await admin.from('formation_relances').delete().eq('id', relanceId)
    return { ok: false, error: 'Enregistrement impossible. Aucun e-mail n’a été envoyé.' }
  }

  let envoyes = 0
  for (const d of prepares) {
    const mail = composerEmailRelance({ prenom: d.prenom, objet: lu.valeurs.objet, message: lu.valeurs.message, lien: `${site()}/ressources/${d.jeton}` })
    if (await sendEmail({ to: d.email, subject: mail.sujet, text: mail.texte, html: mail.html, headers: mail.entetes })) {
      envoyes++
      await admin.from('formation_relance_destinataires').update({ envoye: true }).eq('jeton_empreinte', empreinteJeton(d.jeton))
    }
  }
  revalidatePath(`/admin/entreprise/${entrepriseId}`)
  return { ok: true, envoyes, refuses: prepares.length - envoyes }
}
