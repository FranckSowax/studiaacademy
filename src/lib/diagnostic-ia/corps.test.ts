import { describe, expect, it } from 'vitest'
import { lireCorpsBorne } from './corps'

const MAX = 100
const requete = (corps: BodyInit | null, entetes: Record<string, string> = {}) =>
  new Request('https://exemple.test/', { method: 'POST', body: corps, headers: entetes })

/** Corps servi par morceaux, sans `Content-Length` ; compte les morceaux réellement tirés. */
function flux(morceaux: string[]) {
  const tires = { n: 0 }
  const encodeur = new TextEncoder()
  const corps = new ReadableStream<Uint8Array>({
    pull(controleur) {
      const suivant = morceaux[tires.n]
      if (suivant === undefined) return controleur.close()
      tires.n++
      controleur.enqueue(encodeur.encode(suivant))
    },
  })
  // `duplex` est exigé par Node pour un corps en flux ; absent du type DOM.
  const init = { method: 'POST', body: corps, duplex: 'half' } as RequestInit
  return { requete: new Request('https://exemple.test/', init), tires }
}

describe('lireCorpsBorne', () => {
  it('rend le texte d’un corps sous la borne', async () => {
    expect(await lireCorpsBorne(requete('{"a":"é"}'), MAX)).toEqual({ ok: true, texte: '{"a":"é"}' })
  })
  it('rend un texte vide pour un corps absent', async () => {
    expect(await lireCorpsBorne(requete(null), MAX)).toEqual({ ok: true, texte: '' })
  })
  it('accepte un corps qui fait exactement la borne', async () => {
    expect(await lireCorpsBorne(requete('x'.repeat(MAX)), MAX)).toEqual({ ok: true, texte: 'x'.repeat(MAX) })
  })
  it('compte les octets, pas les caractères', async () => {
    // 60 caractères accentués : 60 caractères, 120 octets en UTF-8.
    const accentue = 'é'.repeat(60)
    expect(accentue.length).toBeLessThanOrEqual(MAX)
    expect(await lireCorpsBorne(requete(accentue), MAX)).toEqual({ ok: false })
  })
  it('refuse dès l’en-tête Content-Length, sans lire le corps', async () => {
    const { requete: r } = flux(['petit'])
    const annoncee = { headers: new Headers({ 'content-length': String(MAX + 1) }), body: r.body } as unknown as Request
    expect(await lireCorpsBorne(annoncee, MAX)).toEqual({ ok: false })
    // Aucun lecteur n'a été posé sur le flux : rien n'en a été lu.
    expect(r.body!.locked).toBe(false)
    expect(r.bodyUsed).toBe(false)
  })
  it('ne croit pas un Content-Length menteur : petit en-tête, gros corps', async () => {
    const { requete: r } = flux(['x'.repeat(60), 'x'.repeat(60), 'x'.repeat(60)])
    const menteuse = { headers: new Headers({ 'content-length': '10' }), body: r.body } as unknown as Request
    expect(await lireCorpsBorne(menteuse, MAX)).toEqual({ ok: false })
  })
  it('coupe un corps sans Content-Length dès que la borne est dépassée, sans tirer la suite', async () => {
    const { requete: r, tires } = flux(Array.from({ length: 50 }, () => 'x'.repeat(60)))
    expect(r.headers.get('content-length')).toBeNull()
    expect(await lireCorpsBorne(r, MAX)).toEqual({ ok: false })
    // La borne tombe au 2e morceau ; le flux peut en avoir préparé un d'avance, jamais les 50.
    expect(tires.n).toBeLessThanOrEqual(3)
  })
  it('recolle un caractère coupé entre deux morceaux', async () => {
    const octets = new TextEncoder().encode('é')
    const corps = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(octets.slice(0, 1))
        c.enqueue(octets.slice(1))
        c.close()
      },
    })
    const r = { headers: new Headers(), body: corps } as unknown as Request
    expect(await lireCorpsBorne(r, MAX)).toEqual({ ok: true, texte: 'é' })
  })
})
