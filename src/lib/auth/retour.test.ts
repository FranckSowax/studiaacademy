import { describe, expect, it } from 'vitest'
import { avecRetour, cookieRetour, lireCookieRetour, lireRetour } from './retour'

describe('lireRetour', () => {
  it('garde un chemin du site, avec ses paramètres', () => {
    expect(lireRetour('/cadeau/abc123')).toBe('/cadeau/abc123')
    expect(lireRetour('/formations/en-ligne/excel?onglet=programme')).toBe('/formations/en-ligne/excel?onglet=programme')
  })
  it('refuse une autre origine', () => {
    for (const v of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'cadeau/abc', 'javascript:alert(1)']) {
      expect(lireRetour(v)).toBeNull()
    }
  })
  it('refuse une valeur absente ou démesurée', () => {
    expect(lireRetour(null)).toBeNull()
    expect(lireRetour('')).toBeNull()
    expect(lireRetour(`/${'x'.repeat(600)}`)).toBeNull()
  })
  it('refuse les pages de connexion (pas de boucle)', () => {
    expect(lireRetour('/login')).toBeNull()
    expect(lireRetour('/login?redirect=/x')).toBeNull()
    expect(lireRetour('/signup')).toBeNull()
    expect(lireRetour('/auth/callback')).toBeNull()
    expect(lireRetour('/authentique')).toBe('/authentique')
  })
})

describe('avecRetour', () => {
  it('ajoute le chemin encodé', () => {
    expect(avecRetour('/login', '/cadeau/abc')).toBe('/login?redirect=%2Fcadeau%2Fabc')
    expect(avecRetour('/auth/apres-connexion?x=1', '/a?b=c')).toBe('/auth/apres-connexion?x=1&redirect=%2Fa%3Fb%3Dc')
  })
  it('laisse la page telle quelle sans retour sûr', () => {
    expect(avecRetour('/signup', null)).toBe('/signup')
    expect(avecRetour('/login', '//evil.example')).toBe('/login')
  })
})

describe('cookie de retour', () => {
  it('se pose puis se relit', () => {
    const pose = cookieRetour('/cadeau/abc?x=1')
    expect(pose).toContain('Max-Age=3600')
    const valeur = pose.split(';')[0]
    expect(lireCookieRetour(`autre=1; ${valeur}; encore=2`)).toBe('/cadeau/abc?x=1')
  })
  it("s'efface sans retour", () => {
    expect(cookieRetour(null)).toContain('Max-Age=0')
  })
  it('ignore un cookie absent, falsifié ou illisible', () => {
    expect(lireCookieRetour(null)).toBeNull()
    expect(lireCookieRetour('autre=1')).toBeNull()
    expect(lireCookieRetour('studia_retour=%2F%2Fevil.example')).toBeNull()
    expect(lireCookieRetour('studia_retour=%E0%A4%A')).toBeNull()
  })
})
