import { describe, expect, it } from 'vitest'
import { cadeauxAAnnuler, type CadeauImpaye, type PaiementCadeau } from './rattrapage-regles'

const MAINTENANT = '2026-12-10T12:00:00.000Z'
const H = (heures: number) => new Date(Date.parse(MAINTENANT) - heures * 3600 * 1000).toISOString()
const cadeau = (id: string, creeIlYaHeures: number): CadeauImpaye => ({ id, creeLe: H(creeIlYaHeures) })
const paiement = (cadeauId: string, statut: PaiementCadeau['statut']): PaiementCadeau => ({ cadeauId, statut })

describe('cadeaux impayés à annuler', () => {
  it('annule un cadeau dont le paiement a échoué, même récent', () => {
    expect(cadeauxAAnnuler([cadeau('a', 1)], [paiement('a', 'echec')], MAINTENANT)).toEqual(['a'])
  })
  it('garde un cadeau sans paiement depuis moins de 24 h (commande en cours)', () => {
    expect(cadeauxAAnnuler([cadeau('a', 23)], [], MAINTENANT)).toEqual([])
  })
  it('annule un cadeau sans paiement depuis plus de 24 h', () => {
    expect(cadeauxAAnnuler([cadeau('a', 25)], [], MAINTENANT)).toEqual(['a'])
  })
  it('garde un cadeau dont un paiement est en cours, même après un échec', () => {
    const paiements = [paiement('a', 'echec'), paiement('a', 'en_attente')]
    expect(cadeauxAAnnuler([cadeau('a', 48)], paiements, MAINTENANT)).toEqual([])
  })
  it('garde un cadeau dont un paiement est payé (la base le confirmera)', () => {
    expect(cadeauxAAnnuler([cadeau('a', 48)], [paiement('a', 'echec'), paiement('a', 'paye')], MAINTENANT)).toEqual([])
  })
  it('garde un cadeau dont le seul paiement est en attente, même ancien', () => {
    expect(cadeauxAAnnuler([cadeau('a', 72)], [paiement('a', 'en_attente')], MAINTENANT)).toEqual([])
  })
  it('ne mélange pas les paiements de cadeaux différents', () => {
    const paiements = [paiement('a', 'echec'), paiement('b', 'en_attente')]
    expect(cadeauxAAnnuler([cadeau('a', 2), cadeau('b', 2)], paiements, MAINTENANT)).toEqual(['a'])
  })
})
