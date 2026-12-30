import { describe, expect, it } from 'vitest'
import { avecCouvertures, avecDurees, concoursAccueil } from './galerie-prepas'
import { type Concours, jourMois } from './regles'

const formation = (p: Partial<Parameters<typeof avecCouvertures>[1][number]> = {}) => ({
  cover_image: 'https://x/standard.jpg',
  formule_concours: 'standard',
  concours_id: 'c1',
  ...p,
})

describe('avecCouvertures', () => {
  it('donne à chaque fiche la couverture de sa préparation, la Standard d’abord, et null sans préparation', () => {
    const r = avecCouvertures(
      [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }],
      [
        formation({ formule_concours: 'commando', cover_image: 'https://x/commando.jpg' }),
        formation(),
        formation({ concours_id: 'c2', cover_image: '  ' }),
      ],
    )
    expect(r.map((c) => c.couverture_prepa)).toEqual(['https://x/standard.jpg', null, null])
  })
})

describe('avecDurees', () => {
  it('rattache les durées annoncées, et null aux autres fiches', () => {
    const r = avecDurees(
      [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }],
      [
        formation({ duree_estimee: 'Standard : 5 semaines · Intensif : 3 semaines · Commando : 2 semaines' }),
        formation({ concours_id: 'c2', duree_estimee: '12 semaines' }),
      ],
    )
    expect(r.map((c) => c.durees_prepa)).toEqual([{ standard: 5, intensif: 3, commando: 2 }, null, null])
  })
})

describe('concoursAccueil', () => {
  const fiche = (id: string, p: Partial<Concours> = {}) =>
    ({ id, intitule: id, statut: 'a_confirmer', famille: 'concours', priorite: 'P1', mis_en_avant: false, date_ouverture: null, date_limite: null, date_epreuve: null, ...p }) as Concours

  it('met les dates proches d’abord, puis les préparations prêtes, puis le reste', () => {
    const r = concoursAccueil(
      [fiche('a'), fiche('b', { couverture_prepa: 'https://x/b.jpg' }), fiche('c', { date_limite: '2027-03-01' }), fiche('d', { date_epreuve: '2027-01-10' })],
      '2026-12-30',
    )
    expect(r.map((c) => c.id)).toEqual(['d', 'c', 'b', 'a'])
  })

  it('garde l’ordre des dates même si une fiche est mise en avant', () => {
    const r = concoursAccueil(
      [
        fiche('loin', { date_limite: '2027-04-17', mis_en_avant: true }),
        fiche('prepa', { couverture_prepa: 'https://x/b.jpg' }),
        fiche('choisie', { mis_en_avant: true }),
        fiche('proche', { date_limite: '2027-01-29' }),
      ],
      '2026-12-30',
    )
    expect(r.map((c) => c.id)).toEqual(['proche', 'loin', 'choisie', 'prepa'])
  })

  it('écarte les sessions closes et respecte le maximum', () => {
    const r = concoursAccueil([fiche('a', { statut: 'clos' }), fiche('b'), fiche('c')], '2026-12-30', 1)
    expect(r.map((c) => c.id)).toEqual(['b'])
  })
})

describe('jourMois', () => {
  it('écrit « 1er » pour le premier du mois seulement', () => {
    expect(jourMois('2027-01-01')).toBe('1er janvier')
    expect(jourMois('2027-01-11')).toBe('11 janvier')
  })
})
