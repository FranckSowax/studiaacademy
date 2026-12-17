import { LIBELLE_REPONSE, REPONSES } from './relance-regles'

/**
 * E-mail de relance après formation : le message de l'admin, le lien vers
 * les ressources, trois liens de réponse et le lien de désinscription.
 * Les liens de réponse ne font que présélectionner un bouton sur la page :
 * rien n'est enregistré à l'ouverture.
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
 * const mail = composerEmailRelance({ prenom: 'Awa', objet, message, lien })
 * await sendEmail({ to, subject: mail.sujet, text: mail.texte, html: mail.html, headers: mail.entetes })
 */
export function composerEmailRelance({
  prenom, objet, message, lien,
}: {
  prenom: string | null
  objet: string
  message: string
  /** Lien personnel, sans paramètre : https://…/ressources/<jeton> */
  lien: string
}): ContenuEmailRelance {
  const salut = prenom?.trim() ? `Bonjour ${prenom.trim()},` : 'Bonjour,'
  const desinscription = `${lien}/desinscription`
  const reponses = REPONSES.map((r) => ({ libelle: LIBELLE_REPONSE[r], url: `${lien}?r=${r}` }))

  const texte = [
    salut,
    '',
    message,
    '',
    `Ouvrir mes ressources : ${lien}`,
    '',
    'Avez-vous refait votre tâche ?',
    ...reponses.map((r) => `- ${r.libelle} : ${r.url}`),
    '',
    'L’équipe Studia Academy',
    '',
    `Ne plus recevoir ces messages : ${desinscription}`,
  ].join('\n')

  const bouton = (libelle: string, url: string, plein: boolean) =>
    `<a href="${html(url)}" style="display:inline-block;margin:4px 6px 4px 0;padding:11px 16px;border-radius:8px;font-weight:600;text-decoration:none;` +
    `${plein ? `background:${ORANGE};color:#ffffff` : `border:1px solid ${ORANGE};color:#a84d16`}">${html(libelle)}</a>`

  const corps =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${ENCRE};max-width:560px">` +
    `<p>${html(salut)}</p>` +
    `<p style="white-space:pre-wrap">${html(message)}</p>` +
    `<p>${bouton('Ouvrir mes ressources', lien, true)}</p>` +
    `<p style="margin-top:22px;font-weight:600">Avez-vous refait votre tâche ?</p>` +
    `<p>${reponses.map((r) => bouton(r.libelle, r.url, false)).join('')}</p>` +
    `<p>L’équipe Studia Academy</p>` +
    `<p style="margin-top:26px;font-size:12px;color:${GRIS}">Vous recevez ce message parce que vous avez suivi une formation Studia Academy. ` +
    `<a href="${html(desinscription)}" style="color:${GRIS}">Ne plus recevoir ces messages</a>.</p>` +
    `</div>`

  return { sujet: objet, texte, html: corps, entetes: { 'List-Unsubscribe': `<${desinscription}>` } }
}
