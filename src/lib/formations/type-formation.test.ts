import { describe, expect, it } from 'vitest'
import {
  estTypeFormation,
  libelleTypeFormation,
  normaliserTypeFormation,
  regrouperParType,
  TYPE_FORMATION_PAR_DEFAUT,
  TYPES_ACCUEIL,
  TYPES_FORMATION,
} from './type-formation'

describe('TYPES_FORMATION', () => {
  it('suit l’ordre demandé, avec les libellés accentués', () => {
    expect(TYPES_FORMATION.map(libelleTypeFormation)).toEqual([
      'Ateliers & Masterclass',
      'Formations courtes',
      'Formations certifiantes',
      'Formations partenaires',
      'Formations métier',
      'Formations entreprise',
      'Préparations concours & recrutements',
    ])
  })

  it('met sur l’accueil les trois premières catégories', () => {
    expect(TYPES_ACCUEIL).toEqual(['atelier_masterclass', 'formation_courte', 'formation_certifiante'])
  })

  it('a « Formations courtes » pour valeur par défaut', () => {
    expect(TYPE_FORMATION_PAR_DEFAUT).toBe('formation_courte')
  })
})

describe('estTypeFormation', () => {
  it('reconnaît les sept valeurs', () => {
    for (const t of TYPES_FORMATION) expect(estTypeFormation(t)).toBe(true)
  })

  it('refuse le reste', () => {
    for (const v of ['', 'Formations courtes', 'FORMATION_COURTE', null, undefined, 3, {}]) {
      expect(estTypeFormation(v)).toBe(false)
    }
  })
})

describe('libelleTypeFormation', () => {
  it('rend null pour une valeur inconnue ou absente', () => {
    expect(libelleTypeFormation('inconnu')).toBeNull()
    expect(libelleTypeFormation(null)).toBeNull()
    expect(libelleTypeFormation(undefined)).toBeNull()
  })
})

describe('normaliserTypeFormation', () => {
  it('garde une valeur valide', () => {
    expect(normaliserTypeFormation('formation_metier')).toBe('formation_metier')
  })

  it('retombe sur la valeur par défaut (colonne absente avant la migration)', () => {
    expect(normaliserTypeFormation(undefined)).toBe('formation_courte')
    expect(normaliserTypeFormation('n’importe quoi')).toBe('formation_courte')
  })
})

describe('regrouperParType', () => {
  const f = (id: string, type_formation?: string | null) => ({ id, type_formation })

  it('regroupe dans l’ordre des catégories et garde l’ordre des formations', () => {
    const groupes = regrouperParType([
      f('a', 'formation_certifiante'),
      f('b', 'atelier_masterclass'),
      f('c', 'formation_certifiante'),
      f('d', 'formation_entreprise'),
    ])
    expect(groupes.map((g) => [g.type, g.libelle, g.items.map((i) => i.id)])).toEqual([
      ['atelier_masterclass', 'Ateliers & Masterclass', ['b']],
      ['formation_certifiante', 'Formations certifiantes', ['a', 'c']],
      ['formation_entreprise', 'Formations entreprise', ['d']],
    ])
  })

  it('omet les catégories vides', () => {
    expect(regrouperParType([])).toEqual([])
  })

  it('range une formation sans catégorie connue dans « Formations courtes »', () => {
    const groupes = regrouperParType([f('a'), f('b', null), f('c', 'zzz')])
    expect(groupes).toHaveLength(1)
    expect(groupes[0].type).toBe('formation_courte')
    expect(groupes[0].items.map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })

  it('ne rend que les catégories demandées, dans l’ordre demandé, même vides', () => {
    const groupes = regrouperParType(
      [f('a', 'formation_courte'), f('b', 'formation_partenaire')],
      { types: ['formation_certifiante', 'formation_courte'], garderVides: true },
    )
    expect(groupes.map((g) => [g.type, g.items.length])).toEqual([
      ['formation_certifiante', 0],
      ['formation_courte', 1],
    ])
  })
})
