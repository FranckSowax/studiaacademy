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

  it('formateur : huit entrées, Rémunération et Messages entre Ressources et Notifications, sans QCM, Kahoot, correction, classes ni outils IA', () => {
    const menu = menuFormateur({ formateur: true })
    expect(chemins(menu)).toEqual([
      '/professeur',
      '/professeur/formations',
      '/professeur/sessions',
      '/professeur/participants',
      '/professeur/ressources',
      '/professeur/remuneration',
      '/professeur/messages',
      '/professeur/notifications',
    ])
    expect(chemins(menu).join(' ')).not.toMatch(/qcm|kahoot|correction|classes|outils/)
  })
  it('pas formateur : seulement l’accueil', () => {
    expect(chemins(menuFormateur({ formateur: false }))).toEqual(['/professeur'])
  })
})
