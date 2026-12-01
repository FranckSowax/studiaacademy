import { describe, expect, it } from 'vitest'
import { badge, heuresParAn, joursDeTravail, libellePotentiel, potentiel } from './baremes'

describe('heuresParAn', () => {
  it('multiplie la fréquence par la durée', () => {
    expect(heuresParAn('jour', 'd22')).toBe(84)
    expect(heuresParAn('semaine', 'd90')).toBe(69)
    expect(heuresParAn('plusieurs', 'd150')).toBe(1725)
    expect(heuresParAn('mois', 'd10')).toBe(2)
  })
  it('convertit en jours de 8 heures', () => {
    expect(joursDeTravail(84)).toBe(11)
    expect(joursDeTravail(0)).toBe(0)
  })
})

describe('potentiel', () => {
  it('reproduit les deux exemples du document de référence', () => {
    expect(
      potentiel({ freq: 'jour', dur: 'd22', source: ['oral', 'terrain'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] }),
    ).toBe(80)
    expect(
      potentiel({ freq: 'semaine', dur: 'd90', source: ['excel', 'logiciel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['rassembler', 'alerter'] }),
    ).toBe(67)
  })
  it('plafonne les difficultés à 26 et le total à 97', () => {
    expect(
      potentiel({
        freq: 'plusieurs', dur: 'd150', source: ['excel', 'papier'],
        pain: ['ressaisir', 'rassembler', 'calculer', 'rediger'], format: 'toujours', wish: ['calculs'],
      }),
    ).toBe(97)
  })
  it('ne descend pas sous 8', () => {
    expect(potentiel({ freq: 'mois', dur: 'd10', source: [], pain: [], format: null, wish: [] })).toBe(16)
    expect(potentiel({ freq: null, dur: 'd10', source: [], pain: [], format: null, wish: [] })).toBeNull()
  })
  it('compte les sources numériques et papier une seule fois chacune', () => {
    const base = { freq: 'mois' as const, dur: 'd10' as const, pain: [], format: null, wish: [] }
    expect(potentiel({ ...base, source: ['excel', 'mails', 'logiciel'] })).toBe(21)
    expect(potentiel({ ...base, source: ['papier', 'oral'] })).toBe(19)
    expect(potentiel({ ...base, source: ['excel', 'oral'] })).toBe(24)
  })
})

describe('libellés et badge', () => {
  it('classe le potentiel', () => {
    expect(libellePotentiel(70)).toBe('Fort potentiel')
    expect(libellePotentiel(50)).toBe('Bon potentiel')
    expect(libellePotentiel(49)).toBe('Potentiel à explorer')
  })
  it('attribue le badge dans l’ordre des règles', () => {
    expect(badge(3, 10).id).toBe('pionnier')
    expect(badge(2, 250).id).toBe('gisement')
    expect(badge(1, 249).id).toBe('explorateur')
    expect(badge(0, 0).id).toBe('pret')
  })
})
