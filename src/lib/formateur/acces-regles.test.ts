import { describe, expect, it } from 'vitest'
import { menuFormateur, situationAcces } from './acces-regles'

describe('situation d’accès', () => {
  it('formateur désigné : espace complet', () => {
    expect(situationAcces({ formateur: true, ancienProfesseur: false })).toBe('formateur')
  })
  it('ancien mode professeur sans être formateur : outils scolaires seuls', () => {
    expect(situationAcces({ formateur: false, ancienProfesseur: true })).toBe('outils_scolaires')
  })
  it('les deux : espace complet (les outils scolaires s’ajoutent au menu)', () => {
    expect(situationAcces({ formateur: true, ancienProfesseur: true })).toBe('formateur')
  })
  it('ni l’un ni l’autre : refusé', () => {
    expect(situationAcces({ formateur: false, ancienProfesseur: false })).toBe('refuse')
  })
})

describe('menu', () => {
  const chemins = (m: ReturnType<typeof menuFormateur>) => m.principal.map((e) => e.href)

  it('formateur : cinq entrées, sans QCM ni Kahoot ni outils IA', () => {
    const menu = menuFormateur({ formateur: true, ancienProfesseur: false })
    expect(chemins(menu)).toEqual([
      '/professeur',
      '/professeur/sessions',
      '/professeur/participants',
      '/professeur/ressources',
      '/professeur/notifications',
    ])
    expect(menu.scolaire).toEqual([])
  })
  it('ancien professeur seul : pas de module formateur, ses deux outils', () => {
    const menu = menuFormateur({ formateur: false, ancienProfesseur: true })
    expect(chemins(menu)).toEqual(['/professeur'])
    expect(menu.scolaire.map((e) => e.href)).toEqual(['/professeur/correction', '/professeur/classes'])
  })
  it('jamais de QCM ni de Kahoot', () => {
    const menu = menuFormateur({ formateur: true, ancienProfesseur: true })
    const tous = [...menu.principal, ...menu.scolaire].map((e) => e.href).join(' ')
    expect(tous).not.toMatch(/qcm|kahoot|outils/)
  })
})
