/**
 * E-mail de relance après formation : le message de l'admin, le lien vers
 * « Mon suivi » dans le compte du participant, l'aide à la première connexion,
 * les ressources sans compte et le lien de désinscription.
 */

const ORANGE = '#e97e42'
const ENCRE = '#1f2937'
const GRIS = '#6b7280'

const html = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export interface ContenuEmailRelance {
  sujet: string
  texte: string
  html: string
  /** En-têtes à passer à `sendEmail` (désinscription en un clic). */
  entetes: Record<string, string>
}

/**
 * @example
 * const mail = composerEmailRelance({ prenom: 'Awa', objet, message, suivi, motDePasse, lien })
 * await sendEmail({ to, subject: mail.sujet, text: mail.texte, html: mail.html, headers: mail.entetes })
 */
export function composerEmailRelance({
  prenom, objet, message, suivi, motDePasse, lien,
}: {
  prenom: string | null
  objet: string
  message: string
  /** Page « Mon suivi » de la formation : demande la connexion, puis y ramène. */
  suivi: string
  /** Page où choisir un mot de passe : les comptes créés pendant l'atelier n'en ont pas. */
  motDePasse: string
  /** Lien personnel, sans paramètre : https://…/ressources/<jeton> */
  lien: string
}): ContenuEmailRelance {
  const salut = prenom?.trim() ? `Bonjour ${prenom.trim()},` : 'Bonjour,'
  const desinscription = `${lien}/desinscription`

  const texte = [
    salut,
    '',
    message,
    '',
    `Ouvrir mon suivi : ${suivi}`,
    '',
    `Première connexion ? Choisissez votre mot de passe avec cette adresse e-mail : ${motDePasse}`,
    `Voir seulement les ressources, sans compte : ${lien}`,
    '',
    'L’équipe Studia Academy',
    '',
    `Ne plus recevoir ces messages : ${desinscription}`,
  ].join('\n')

  const corps =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${ENCRE};max-width:560px">` +
    `<p>${html(salut)}</p>` +
    `<p style="white-space:pre-wrap">${html(message)}</p>` +
    `<p><a href="${html(suivi)}" style="display:inline-block;padding:11px 16px;border-radius:8px;font-weight:600;text-decoration:none;background:${ORANGE};color:#ffffff">Ouvrir mon suivi</a></p>` +
    `<p>Première connexion ? <a href="${html(motDePasse)}" style="color:#a84d16">Choisissez votre mot de passe</a> avec cette adresse e-mail.</p>` +
    `<p><a href="${html(lien)}" style="color:#a84d16">Voir seulement les ressources, sans compte</a></p>` +
    `<p>L’équipe Studia Academy</p>` +
    `<p style="margin-top:26px;font-size:12px;color:${GRIS}">Vous recevez ce message parce que vous avez suivi une formation Studia Academy. ` +
    `<a href="${html(desinscription)}" style="color:${GRIS}">Ne plus recevoir ces messages</a>.</p>` +
    `</div>`

  return { sujet: objet, texte, html: corps, entetes: { 'List-Unsubscribe': `<${desinscription}>` } }
}
