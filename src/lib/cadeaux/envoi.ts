// ============================================
// Offrir une formation — envoi des messages (serveur uniquement)
// ============================================
// Après la confirmation du paiement : un lien par bénéficiaire, par e-mail et
// WhatsApp selon ce qui a été saisi, puis le récapitulatif à l'acheteur.

import { createAdminClient } from '@/lib/supabase/admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { dateEvenement } from '@/lib/events/rules'
import { sendWhatsApp } from '@/lib/whatsapp'
import { nouveauJeton } from './jeton'
import { messageAcheteur, messageBeneficiaire } from './messages'

type Admin = ReturnType<typeof createAdminClient>

const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')

export interface CadeauComplet {
  id: string
  cible_type: 'formation' | 'evenement'
  formation_id: string | null
  session_id: string | null
  acheteur_nom: string
  acheteur_phone: string
  acheteur_email: string | null
  message: string | null
  prix_unitaire: number
  nb_beneficiaires: number
  montant: number
  statut: 'en_attente_paiement' | 'paye' | 'annule'
}

export interface CibleCadeau {
  titre: string
  /** Chemin de la fiche publique. */
  chemin: string
  /** Formation en ligne : slug ; sert au lien après activation. */
  slug: string | null
  /** Événement : date ISO de début, et rappel « date, lieu » prêt à afficher. */
  dateDebut: string | null
  rappel: string | null
}

/** Ce qu'un cadeau offre : titre et fiche de la formation ou de l'événement. */
export async function lireCible(admin: Admin, cadeau: Pick<CadeauComplet, 'cible_type' | 'formation_id' | 'session_id'>): Promise<CibleCadeau | null> {
  if (cadeau.cible_type === 'formation') {
    const { data } = await admin.from('formations').select('titre, slug').eq('id', cadeau.formation_id as string).maybeSingle()
    if (!data) return null
    return { titre: data.titre as string, chemin: `/formations/en-ligne/${data.slug}`, slug: data.slug as string, dateDebut: null, rappel: null }
  }
  const { data } = await admin
    .from('presentiel_sessions')
    .select('titre, date_debut, lieu, ville')
    .eq('id', cadeau.session_id as string)
    .maybeSingle()
  if (!data) return null
  const lieu = (data.lieu as string | null) || (data.ville as string | null) || 'Libreville'
  return {
    titre: data.titre as string,
    chemin: '/formations/presentiel',
    slug: null,
    dateDebut: data.date_debut as string,
    rappel: `${dateEvenement(data.date_debut as string)}, ${lieu}`,
  }
}

interface LigneBeneficiaire {
  id: string
  prenom: string
  nom: string
  email: string | null
  phone: string | null
}

/**
 * Envoie son lien à un bénéficiaire et enregistre le résultat de chaque canal.
 * Tire un nouveau jeton : un lien déjà envoyé cesse de fonctionner.
 * Retourne true si au moins un canal a accepté le message.
 */
export async function envoyerLien(admin: Admin, cadeau: CadeauComplet, cible: CibleCadeau, b: LigneBeneficiaire): Promise<boolean> {
  const { jeton, empreinte } = nouveauJeton()
  // WHY: l'empreinte est écrite AVANT l'envoi — un message parti avec un lien
  // que la base ne connaît pas serait un cadeau perdu.
  const { data: modifiees, error } = await admin
    .from('cadeaux_beneficiaires')
    .update({ jeton_hash: empreinte })
    .eq('id', b.id)
    .in('statut', ['en_attente', 'envoye'])
    .select('id')
  if (error) {
    console.error(`[cadeaux] jeton non enregistré: ${error.code ?? ''}`)
    return false
  }
  // WHY: aucune ligne modifiée = bénéficiaire activé ou annulé entre-temps ; un
  // message avec un lien que la base ne connaît pas ne doit pas partir.
  if (!modifiees || modifiees.length === 0) {
    console.error('[cadeaux] jeton non enregistré: bénéficiaire non modifiable')
    return false
  }
  const contenu = messageBeneficiaire({
    prenom: b.prenom,
    acheteur: cadeau.acheteur_nom,
    titre: cible.titre,
    message: cadeau.message,
    evenement: cible.rappel,
    lien: `${siteUrl()}/cadeau/${jeton}`,
  })
  const [email, whatsapp] = await Promise.all([
    b.email && isEmailConfigured() ? sendEmail({ to: b.email, subject: contenu.sujet, text: contenu.texte, html: contenu.html }) : Promise.resolve(null),
    b.phone ? sendWhatsApp(b.phone, contenu.whatsapp) : Promise.resolve(null),
  ])
  await admin
    .from('cadeaux_beneficiaires')
    .update({ statut: 'envoye', email_envoye: email, whatsapp_envoye: whatsapp, envoye_le: new Date().toISOString() })
    .eq('id', b.id)
    .in('statut', ['en_attente', 'envoye'])
  return email === true || whatsapp === true
}

/**
 * Suite d'un paiement confirmé : envoie chaque lien, puis le récapitulatif à
 * l'acheteur. Ne lève jamais. N'envoie qu'aux bénéficiaires encore
 * « en attente » : un second appel ne renvoie rien.
 *
 * @example
 * await envoyerCadeau(admin, cadeauId)
 */
export async function envoyerCadeau(admin: Admin, cadeauId: string): Promise<void> {
  try {
    const { data } = await admin.from('cadeaux').select('*').eq('id', cadeauId).maybeSingle()
    const cadeau = data as unknown as CadeauComplet | null
    if (!cadeau || cadeau.statut !== 'paye') return
    const cible = await lireCible(admin, cadeau)
    if (!cible) return
    const { data: lignes } = await admin
      .from('cadeaux_beneficiaires')
      .select('id, prenom, nom, email, phone')
      .eq('cadeau_id', cadeauId)
      .eq('statut', 'en_attente')
    const beneficiaires = (lignes ?? []) as LigneBeneficiaire[]
    if (beneficiaires.length === 0) return
    for (const b of beneficiaires) await envoyerLien(admin, cadeau, cible, b)

    const recap = messageAcheteur({
      acheteur: cadeau.acheteur_nom,
      titre: cible.titre,
      montant: cadeau.montant,
      beneficiaires: beneficiaires.map((b) => `${b.prenom} ${b.nom}`),
    })
    await Promise.all([
      cadeau.acheteur_email && isEmailConfigured()
        ? sendEmail({ to: cadeau.acheteur_email, subject: recap.sujet, text: recap.texte, html: recap.html })
        : Promise.resolve(false),
      sendWhatsApp(cadeau.acheteur_phone, recap.whatsapp),
    ])
  } catch {
    console.error(`[cadeaux] envoi impossible pour ${cadeauId}`)
  }
}
