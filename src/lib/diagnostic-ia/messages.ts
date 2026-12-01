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
