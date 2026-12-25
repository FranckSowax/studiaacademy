// ============================================
// Essai d'une formation interactive — règles communes (sans E/S)
// ============================================
// Partagées par l'essai de 24 h des formateurs et celui de 48 h des prospects.

/** Formation ouverte à l'essai : son code sur Studia Live et son nom. */
export const FORMATION_ESSAI = { code: 'pc-express', titre: 'Clavier Express' } as const

export const HEURE_MS = 3600 * 1000

export type EtatEssai = 'pret' | 'en_cours' | 'termine'

/**
 * Où en est un essai. Sa durée part de la première ouverture.
 *
 * @example
 * etatEssai({ fin_le: null }, new Date()) // 'pret'
 */
export function etatEssai(e: { fin_le: string | null }, maintenant: Date): EtatEssai {
  if (!e.fin_le) return 'pret'
  return new Date(e.fin_le) > maintenant ? 'en_cours' : 'termine'
}

const DOMAINE_ESSAI = '@essai.studia.academy'

/**
 * Identité d'un essai sur Studia Live.
 * WHY: une adresse saisie sans vérification ouvrirait la progression de la
 * personne à qui elle appartient ; l'essai a donc sa propre adresse.
 *
 * @example
 * adresseEssai('ab12') // 'essai-ab12@essai.studia.academy'
 */
export const adresseEssai = (id: string) => `essai-${id}${DOMAINE_ESSAI}`

/** L'adresse vient-elle d'un essai ? Sa progression ne crée alors aucun compte. */
export const estAdresseEssai = (email: string) => email.trim().toLowerCase().endsWith(DOMAINE_ESSAI)
