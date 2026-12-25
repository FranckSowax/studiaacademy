// ============================================
// Essai de 24 h d'une formation interactive — règles pures (sans E/S)
// ============================================

import { z } from 'zod'
import { HEURE_MS } from '@/lib/essais/regles'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { lireSrc } from './depots-regles'

export { adresseEssai, estAdresseEssai, etatEssai, FORMATION_ESSAI, type EtatEssai } from '@/lib/essais/regles'

export const DUREE_ESSAI_MS = 24 * HEURE_MS

export const EssaiSchema = z.object({
  nom: z.string().trim().min(1, 'Indiquez votre nom.').max(120),
  telephone: z.string().transform((v) => normalizePhone(v)).refine(isValidPhone, 'Numéro WhatsApp invalide.'),
  src: z.unknown().transform(lireSrc),
})
export type SaisieEssai = z.input<typeof EssaiSchema>
