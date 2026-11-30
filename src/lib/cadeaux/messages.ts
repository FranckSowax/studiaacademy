// ============================================
// Offrir une formation — contenu des messages (règles pures)
// ============================================

/**
 * Échappe une valeur saisie avant de l'insérer dans du HTML.
 *
 * @example
 * echapper('<b>') // '&lt;b&gt;'
 */
export const echapper = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`

export interface ContenuMessage {
  sujet: string
  /** Version texte de l'e-mail. */
  texte: string
  /** Version HTML de l'e-mail : toute valeur saisie y est échappée. */
  html: string
  whatsapp: string
}

/**
 * Message envoyé à un bénéficiaire.
 * WHY: le mot personnel est saisi par un inconnu — il est repris comme du
 * texte, échappé dans le HTML, jamais interprété.
 *
 * @example
 * messageBeneficiaire({ prenom: 'Awa', acheteur: 'Jean', titre: 'Excel', message: null, evenement: null, lien })
 */
export function messageBeneficiaire(p: {
  prenom: string
  acheteur: string
  titre: string
  message: string | null
  /** Date et lieu, pour un événement ; null pour une formation en ligne. */
  evenement: string | null
  lien: string
}): ContenuMessage {
  const lignes = [
    `Bonjour ${p.prenom},`,
    `${p.acheteur} vous offre la formation « ${p.titre} » chez Studia Academy.`,
    p.evenement ? `Rendez-vous : ${p.evenement}.` : null,
    p.message ? `Son mot pour vous : ${p.message}` : null,
    `Activez votre cadeau ici : ${p.lien}`,
    '— Studia Academy',
  ].filter((l): l is string => l !== null)
  const texte = lignes.join('\n\n')
  const html = lignes
    .map((l) => `<p>${echapper(l).replace(echapper(p.lien), `<a href="${echapper(p.lien)}">${echapper(p.lien)}</a>`)}</p>`)
    .join('')
  return { sujet: `${p.acheteur} vous offre une formation Studia Academy`, texte, html, whatsapp: `🎁 ${texte}` }
}

/** Récapitulatif envoyé à l'acheteur une fois les cadeaux partis. */
export function messageAcheteur(p: { acheteur: string; titre: string; montant: number; beneficiaires: string[] }): ContenuMessage {
  const lignes = [
    `Bonjour ${p.acheteur},`,
    `Votre paiement de ${fcfa(p.montant)} est confirmé. La formation « ${p.titre} » a été offerte à :`,
    p.beneficiaires.map((b) => `• ${b}`).join('\n'),
    'Chacun a reçu son lien pour activer son cadeau. Merci !',
    '— Studia Academy',
  ]
  const texte = lignes.join('\n\n')
  return {
    sujet: 'Votre cadeau est envoyé',
    texte,
    html: lignes.map((l) => `<p>${echapper(l).replace(/\n/g, '<br>')}</p>`).join(''),
    whatsapp: `🎁 ${texte}`,
  }
}
