import { describe, expect, it } from 'vitest'
import { menuFormateur, situationAcces } from './acces-regles'

describe('situation d’accès', () => {
  it('formateur désigné : espace complet', () => {
    expect(situationAcces({ formateur: true })).toBe('formateur')
  })
  it('pas formateur : refusé (un ancien profil professeur ne donne plus rien)', () => {
    expect(situationAcces({ formateur: false })).toBe('refuse')
  })
})

describe('menu', () => {
  const chemins = (m: ReturnType<typeof menuFormateur>) => m.map((e) => e.href)

  it('formateur : cinq entrées, sans QCM, Kahoot, correction, classes ni outils IA', () => {
    const menu = menuFormateur({ formateur: true })
    expect(chemins(menu)).toEqual([
      '/professeur',
      '/professeur/sessions',
      '/professeur/participants',
      '/professeur/ressources',
      '/professeur/notifications',
    ])
    expect(chemins(menu).join(' ')).not.toMatch(/qcm|kahoot|correction|classes|outils/)
  })
  it('pas formateur : seulement l’accueil', () => {
    expect(chemins(menuFormateur({ formateur: false }))).toEqual(['/professeur'])
  })
})
