import { describe, expect, it } from 'vitest'
import { grouperNumeroLocal } from './format-telephone'

describe('grouperNumeroLocal', () => {
  it('groupe un numéro gabonais à 9 chiffres par trois puis par paires', () => {
    expect(grouperNumeroLocal('077670158')).toBe('077 67 01 58')
  })

  it('groupe un ancien numéro à 8 chiffres par paires', () => {
    expect(grouperNumeroLocal('07670158')).toBe('07 67 01 58')
  })

  it('ignore ce qui n’est pas un chiffre', () => {
    expect(grouperNumeroLocal(' 077-67 01.58 ')).toBe('077 67 01 58')
  })

  it('garde un numéro très court tel quel', () => {
    expect(grouperNumeroLocal('58')).toBe('58')
    expect(grouperNumeroLocal('158')).toBe('158')
    expect(grouperNumeroLocal('')).toBe('')
  })
})
