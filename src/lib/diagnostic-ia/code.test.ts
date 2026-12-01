import { describe, expect, it } from 'vitest'
import { estCode, genererCode } from './code'

describe('code public', () => {
  it('fait 8 caractères sans lettre ambiguë', () => {
    for (let i = 0; i < 200; i++) {
      const code = genererCode()
      expect(code).toMatch(/^[a-hjkmnp-z2-9]{8}$/)
      expect(estCode(code)).toBe(true)
    }
  })
  it('ne se répète pas', () => {
    expect(new Set(Array.from({ length: 500 }, genererCode)).size).toBe(500)
  })
  it('refuse toute autre forme', () => {
    for (const v of ['', 'abc', 'ABCDEFGH', 'abcdefg!', 'a'.repeat(13), null, 12345678]) expect(estCode(v)).toBe(false)
  })
})
