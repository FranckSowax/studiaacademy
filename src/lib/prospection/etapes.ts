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
