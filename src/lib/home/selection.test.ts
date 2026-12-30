import { describe, expect, it } from 'vitest'
import { formationsAccueil, resumePrix, selectionAccueil } from './selection'

const f = (slug: string, type_formation: string, prix_fcfa = 20_000) => ({ slug, type_formation, prix_fcfa })
const liste = [
  f('c1', 'formation_courte'),
  f('c2', 'formation_courte'),
  f('c3', 'formation_courte'),
  f('a1', 'atelier_masterclass', 0),
  f('z1', 'formation_certifiante', 90_000),
  f('p1', 'preparation_concours', 50_000),
]

describe('selectionAccueil', () => {
  it('prend une formation de chaque catégorie à tour de rôle, sans les préparations', () => {
    expect(selectionAccueil(liste).map((x) => x.slug)).toEqual(['a1', 'c1', 'z1', 'c2', 'c3'])
  })

  it('respecte le maximum', () => {
    expect(selectionAccueil(liste, [], 2)).toHaveLength(2)
  })

  it('ne répète pas une formation déjà à la une, même avec un paramètre dans le lien', () => {
    const slides = [{ cta_href: '/formations/en-ligne/c1?src=accueil' }, { cta_href: null }]
    expect(selectionAccueil(liste, slides).map((x) => x.slug)).toEqual(['a1', 'c2', 'z1', 'c3'])
  })

  it('accepte une liste vide', () => {
    expect(selectionAccueil([])).toEqual([])
  })
})

describe('resumePrix', () => {
  it('donne le prix le plus bas et le nombre de formations gratuites', () => {
    expect(resumePrix(formationsAccueil(liste))).toEqual({ min: 20_000, gratuites: 1 })
    expect(resumePrix([])).toEqual({ min: null, gratuites: 0 })
  })
})
