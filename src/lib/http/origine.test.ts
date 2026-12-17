import { afterEach, describe, expect, it } from 'vitest'
import { cheminInterne, origineAutorisee, originePublique } from './origine'

function requete(headers: Record<string, string> = {}) {
  return new Request('https://localhost:8080/api/integrations/studia-live/acces?e=x', { headers })
}

describe('originePublique', () => {
  const sauvegarde = process.env.NEXT_PUBLIC_SITE_URL
  afterEach(() => {
    if (sauvegarde === undefined) delete process.env.NEXT_PUBLIC_SITE_URL
    else process.env.NEXT_PUBLIC_SITE_URL = sauvegarde
  })

  it("préfère l'hôte public annoncé par le proxy à l'origine interne du conteneur", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL
    const r = requete({ 'x-forwarded-host': 'studia.academy', 'x-forwarded-proto': 'https' })
    expect(originePublique(r)).toBe('https://studia.academy')
  })

  it('utilise NEXT_PUBLIC_SITE_URL quand elle est configurée, sans / final', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.studia.academy/'
    const r = requete({ 'x-forwarded-host': 'autre.example' })
    expect(originePublique(r)).toBe('https://www.studia.academy')
  })

  it("retombe sur l'origine de la requête sans proxy ni configuration (dev local)", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL
    expect(originePublique(requete())).toBe('https://localhost:8080')
  })

  it('ignore un en-tête x-forwarded-host malformé', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL
    expect(originePublique(requete({ 'x-forwarded-host': 'evil.example/..@' }))).toBe(
      'https://localhost:8080'
    )
  })
})

describe('cheminInterne', () => {
  it('garde un chemin relatif au site', () => {
    expect(cheminInterne('/dashboard?x=1')).toBe('/dashboard?x=1')
  })
  it('refuse une autre origine ou une valeur absente', () => {
    expect(cheminInterne('https://evil.example')).toBe('/')
    expect(cheminInterne('//evil.example')).toBe('/')
    expect(cheminInterne(null, '/dashboard')).toBe('/dashboard')
  })
})

describe('origineAutorisee', () => {
  const sauvegarde = process.env.NEXT_PUBLIC_SITE_URL
  afterEach(() => {
    if (sauvegarde === undefined) delete process.env.NEXT_PUBLIC_SITE_URL
    else process.env.NEXT_PUBLIC_SITE_URL = sauvegarde
  })
  const post = (headers: Record<string, string>) => {
    const h = new Headers(headers)
    return { url: 'https://localhost:8080/api/admin/x', headers: h } as unknown as Request
  }

  it("accepte l'origine dont l'hôte est celui de la requête", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL
    expect(origineAutorisee(post({ origin: 'http://localhost:3000', host: 'localhost:3000' }))).toBe(true)
  })
  it("accepte l'origine publique quand Host est l'hôte interne du conteneur", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL
    const r = post({ origin: 'https://www.studia.academy', host: 'localhost:8080', 'x-forwarded-host': 'www.studia.academy' })
    expect(origineAutorisee(r)).toBe(true)
  })
  it("accepte l'origine du site configuré", () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.studia.academy'
    expect(origineAutorisee(post({ origin: 'https://www.studia.academy', host: 'localhost:8080' }))).toBe(true)
  })
  it('refuse un autre site', () => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.studia.academy'
    expect(origineAutorisee(post({ origin: 'https://pirate.example', host: 'localhost:8080' }))).toBe(false)
  })
  it('refuse une origine illisible sans lever d’exception', () => {
    delete process.env.NEXT_PUBLIC_SITE_URL
    expect(origineAutorisee(post({ origin: 'null', host: 'localhost:8080' }))).toBe(false)
  })
  it("laisse passer une requête sans en-tête Origin", () => {
    expect(origineAutorisee(post({ host: 'localhost:8080' }))).toBe(true)
  })
})
