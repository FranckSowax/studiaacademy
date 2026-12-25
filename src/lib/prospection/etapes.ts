/** Étapes du pipeline et constantes de la prospection, sans dépendance serveur (utilisables côté client). */

export const ETAPES = ['identifie', 'contacte', 'repondu', 'rdv', 'diagnostic', 'proposition', 'gagne', 'perdu'] as const
export type Etape = (typeof ETAPES)[number]

export const LIBELLES_ETAPES: Record<Etape, string> = {
  identifie: 'Identifiée',
  contacte: 'Contactée',
  repondu: 'A répondu',
  rdv: 'Rendez-vous',
  diagnostic: 'Diagnostic lancé',
  proposition: 'Proposition',
  gagne: 'Gagnée',
  perdu: 'Perdue',
}

export const CANAUX_MESSAGE = ['email', 'whatsapp', 'linkedin'] as const
export type CanalMessage = (typeof CANAUX_MESSAGE)[number]

/** Le lien du questionnaire n'existe qu'une fois le diagnostic publié : l'agent écrit ce repère. */
export const REPERE_LIEN = '{{lien_diagnostic}}'

/** Le lien de l'essai de 48 h, créé à l'envoi : réservé aux messages que l'équipe valide. */
export const REPERE_ESSAI = '{{lien_essai}}'

/** Raison affichée quand un message à valider ne peut pas encore partir. */
export const RAISON_VALIDATION = 'Attend la validation de Franck.'

/** Vrai si le message est verrouillé : il demande une validation que personne n'a encore donnée. */
export const attendValidation = (a: { validation_requise?: boolean | null; valide_le?: string | null }) =>
  Boolean(a.validation_requise) && !a.valide_le
