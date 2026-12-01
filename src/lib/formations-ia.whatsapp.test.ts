import { describe, expect, it } from 'vitest'
import { afficherNumeroWhatsApp } from './formations-ia'

describe('afficherNumeroWhatsApp', () => {
  it('affiche un numéro gabonais avec son 0 national : trois chiffres puis des paires', () => {
    expect(afficherNumeroWhatsApp('24177670158')).toBe('+241 077 67 01 58')
    expect(afficherNumeroWhatsApp('241077670158')).toBe('+241 077 67 01 58')
    expect(afficherNumeroWhatsApp('+241 077 67 01 58')).toBe('+241 077 67 01 58')
  })

  it('met en forme un ancien numéro gabonais à 8 chiffres par paires', () => {
    expect(afficherNumeroWhatsApp('24107670158')).toBe('+241 07 67 01 58')
  })

  it('rend un numéro d’un autre pays tel quel, précédé de +', () => {
    expect(afficherNumeroWhatsApp('33612345678')).toBe('+33612345678')
  })
})
