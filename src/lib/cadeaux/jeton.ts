// ============================================
// Jeton du lien d'un cadeau — serveur uniquement
// ============================================

import { createHash, randomBytes } from 'node:crypto'

export const JETON_RE = /^[a-f0-9]{64}$/

/**
 * Empreinte d'un jeton, ou null s'il est mal formé.
 * WHY: la base ne garde que l'empreinte — une lecture de la table ne donne
 * aucun lien utilisable.
 */
export function empreinteJeton(jeton: string): string | null {
  return JETON_RE.test(jeton) ? createHash('sha256').update(jeton).digest('hex') : null
}

/**
 * Nouveau jeton (32 octets aléatoires) et son empreinte.
 *
 * @example
 * const { jeton, empreinte } = nouveauJeton() // jeton → lien, empreinte → base
 */
export function nouveauJeton(): { jeton: string; empreinte: string } {
  const jeton = randomBytes(32).toString('hex')
  return { jeton, empreinte: createHash('sha256').update(jeton).digest('hex') }
}
