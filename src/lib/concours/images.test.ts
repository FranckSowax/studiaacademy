import { describe, expect, it } from 'vitest'
import { typeImage, urlImageAcceptable } from './images'
import { FicheAgentSchema } from './regles'

describe('urlImageAcceptable', () => {
  it('accepte une URL https publique', () => {
    expect(urlImageAcceptable('https://www.beac.int/wp-content/uploads/logo.png')?.hostname).toBe('www.beac.int')
  })
  it.each([
    'http://www.beac.int/logo.png',
    'https://127.0.0.1/logo.png',
    'https://[::1]/logo.png',
    'https://localhost/logo.png',
    'https://intranet/logo.png',
    'https://user:pass@site.org/logo.png',
    'https://site.org:8443/logo.png',
    'pas une url',
    42,
  ])('refuse %s', (v) => {
    expect(urlImageAcceptable(v)).toBeNull()
  })
})

describe('typeImage', () => {
  it('reconnaît JPEG, PNG et WebP par leurs octets', () => {
    expect(typeImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(typeImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe('image/png')
    const webp = new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')
    expect(typeImage(webp)).toBe('image/webp')
  })
  it('refuse le SVG et le HTML', () => {
    expect(typeImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull()
    expect(typeImage(new TextEncoder().encode('<!DOCTYPE html>'))).toBeNull()
  })
})

describe('FicheAgentSchema — image', () => {
  const base = {
    ref_agent: 'CC-099',
    famille: 'concours_emploi',
    zone: 'afrique_centrale',
    intitule: 'Concours test',
    organisme: 'Institution test',
    statut: 'prevu',
    url_officielle: 'https://exemple.org/avis',
    date_verif: '2026-12-17',
  }
  it('accepte une affiche avec sa page', () => {
    const r = FicheAgentSchema.safeParse({ ...base, image: { url: 'https://exemple.org/affiche.jpg', type: 'affiche', page: 'https://exemple.org/avis' } })
    expect(r.success).toBe(true)
  })
  it('refuse une image en http ou d’un type inconnu', () => {
    expect(FicheAgentSchema.safeParse({ ...base, image: { url: 'http://exemple.org/a.jpg', type: 'logo' } }).success).toBe(false)
    expect(FicheAgentSchema.safeParse({ ...base, image: { url: 'https://exemple.org/a.jpg', type: 'photo' } }).success).toBe(false)
  })
})
