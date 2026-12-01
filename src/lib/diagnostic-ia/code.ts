import { randomInt } from 'node:crypto'

// Sans i, l, o, 0, 1 : le code se dicte et se recopie sans erreur.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const LONGUEUR = 8

/**
 * Code public d'un questionnaire (lien `/d/<code>`). Il ne donne accès qu'au questionnaire.
 *
 * @example
 * genererCode() // 'k7m2xq9d'
 */
export function genererCode(): string {
  let code = ''
  for (let i = 0; i < LONGUEUR; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return code
}

/** Forme acceptée par la colonne `code` (contrainte `^[a-z0-9]{6,12}$`). */
export const estCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{6,12}$/.test(v)
