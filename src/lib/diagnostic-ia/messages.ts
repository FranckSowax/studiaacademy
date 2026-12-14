const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')

/** Lien public d'un questionnaire. @example lienQuestionnaire('k7m2xq9d') */
export const lienQuestionnaire = (code: string) => `${siteUrl()}/d/${code}`

/** Annonce au gérant : son questionnaire est publié. */
export function messagePublication(entreprise: string, lien: string): { sujet: string; texte: string; whatsapp: string } {
  const corps =
    `Le questionnaire de diagnostic de ${entreprise} est prêt.\n\n` +
    `Lien à partager à vos équipes :\n${lien}\n\n` +
    `Chaque personne répond en 8 minutes sur son téléphone, sans créer de compte, et repart avec son bilan personnel. ` +
    `Vous suivez le nombre de réponses par département depuis votre espace : ${siteUrl()}/entreprise/diagnostic`
  return {
    sujet: 'Votre diagnostic IA est prêt à partager',
    texte: `Bonjour,\n\n${corps}\n\nL'équipe Studia Academy`,
    whatsapp: `Studia Academy — ${corps}`,
  }
}

/** Message que le gérant transfère à ses équipes. */
export function messageDiffusion(entreprise: string, lien: string): string {
  return (
    `Bonjour à tous,\n\n${entreprise} prépare un atelier avec Studia Academy. Pour qu'il parte de votre travail réel, ` +
    `merci de répondre à ce court questionnaire : où part votre temps ?\n\n${lien}\n\n` +
    `8 minutes sur votre téléphone, sans compte. Vos réponses individuelles sont confidentielles : ` +
    `seules des synthèses par département sont transmises à la direction.`
  )
}

/** Relance à envoyer quelques jours après la diffusion. */
export function messageRelance(lien: string): string {
  return `Rappel : il vous reste quelques jours pour répondre au questionnaire « Où part votre temps ? ». 8 minutes sur votre téléphone :\n${lien}`
}

/**
 * Invitation d'un dirigeant prospecté : ce qu'est le diagnostic, ce qu'il coûte (rien) et ce qu'il rapporte.
 * Relue par l'équipe avant tout envoi : rien ne part automatiquement.
 *
 * @example
 * const m = messageInvitationProspect('SEEG', 'Mme Ndong', lienQuestionnaire('k7m2xq9d'))
 */
export function messageInvitationProspect(
  entreprise: string,
  contact: string,
  lien: string,
): { sujet: string; email: string; whatsapp: string } {
  const salutation = contact.trim() ? `Bonjour ${contact.trim()},` : 'Bonjour,'
  const explication =
    `Nous avons préparé pour ${entreprise} un diagnostic IA gratuit : un questionnaire de 8 minutes, ` +
    `adapté à vos départements, que vos collaborateurs remplissent sur leur téléphone, sans créer de compte.\n\n` +
    `Il répond à une question simple : où part le temps de vos équipes, et sur quelles tâches l'intelligence artificielle ` +
    `peut leur en faire gagner. Chaque participant reçoit son bilan personnel ; ses réponses individuelles restent confidentielles.\n\n` +
    `À la clôture, nous vous présentons la synthèse par département (heures passées par tâche, gains possibles) ` +
    `lors d'une restitution de 30 minutes. C'est gratuit et sans engagement.`
  return {
    sujet: `${entreprise} : où part le temps de vos équipes ? (diagnostic IA gratuit)`,
    email:
      `${salutation}\n\n${explication}\n\nLien à transmettre à vos équipes :\n${lien}\n\n` +
      `Souhaitez-vous que nous en parlions 15 minutes avant de le lancer ?\n\n` +
      `Studia Academy — formations IA et numérique, Libreville\n${siteUrl()}\n\n` +
      `Vous recevez ce message à titre professionnel. Pour ne plus recevoir de message de notre part, répondez « STOP ».`,
    whatsapp: `${salutation} ${explication}\n\nLien du questionnaire : ${lien}\n\nStudia Academy, Libreville`,
  }
}
