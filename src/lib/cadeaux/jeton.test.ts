import { describe, expect, it } from 'vitest'
import { JETON_RE, empreinteJeton, nouveauJeton } from './jeton'

describe('jeton d’un cadeau', () => {
  it('64 caractères hexadécimaux, différent à chaque tirage', () => {
    const a = nouveauJeton()
    expect(JETON_RE.test(a.jeton)).toBe(true)
    expect(nouveauJeton().jeton).not.toBe(a.jeton)
  })
  it('l’empreinte est celle du jeton, et n’est pas le jeton', () => {
    const { jeton, empreinte } = nouveauJeton()
    expect(empreinte).toBe(empreinteJeton(jeton))
    expect(empreinte).not.toBe(jeton)
    expect(empreinte).toMatch(/^[a-f0-9]{64}$/)
  })
  it('un jeton mal formé n’a pas d’empreinte', () => {
    expect(empreinteJeton('../../etc')).toBeNull()
    expect(empreinteJeton('')).toBeNull()
  })
})
