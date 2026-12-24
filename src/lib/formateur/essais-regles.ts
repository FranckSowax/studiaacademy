// ============================================
// Essai de 24 h d'une formation interactive — règles pures (sans E/S)
// ============================================

import { z } from 'zod'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { lireSrc } from './depots-regles'

/** Formation ouverte à l'essai : son code sur Studia Live et son nom. */
export const FORMATION_ESSAI = { code: 'pc-express', titre: 'Clavier Express' } as const

export const DUREE_ESSAI_MS = 24 * 3600 * 1000

export const EssaiSchema = z.object({
  nom: z.string().trim().min(1, 'Indiquez votre nom.').max(120),
  telephone: z.string().transform((v) => normalizePhone(v)).refine(isValidPhone, 'Numéro WhatsApp invalide.'),
  src: z.unknown().transform(lireSrc),
})
export type SaisieEssai = z.input<typeof EssaiSchema>

export type EtatEssai = 'pret' | 'en_cours' | 'termine'

/**
 * Où en est un essai. Les 24 h partent de la première ouverture.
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
