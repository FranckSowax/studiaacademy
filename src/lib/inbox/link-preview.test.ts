import { beforeEach, describe, expect, it, vi } from 'vitest'

const safeFetch = vi.fn()
vi.mock('@/lib/security/safe-fetch', () => ({ safeFetch: (...args: unknown[]) => safeFetch(...args) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

const { extractPreviewImageUrl, fetchLinkPreviewImage, firstUrl, MAX_PREVIEW_CAPTION_LENGTH } = await import(
  './link-preview'
)

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])

function response(contentType: string, body: string | Uint8Array, ok = true) {
  const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body
  return { ok, status: ok ? 200 : 404, contentType, bytes, text: () => new TextDecoder().decode(bytes) }
}

describe('firstUrl', () => {
  it('trouve le premier lien et retire la ponctuation finale', () => {
    expect(firstUrl('Inscrivez-vous ici : https://www.studia.academy/formations. Merci')).toBe(
      'https://www.studia.academy/formations',
    )
  })

  it('garde les paramètres de requête', () => {
    expect(firstUrl('Voir https://a.com/x?y=1&z=2 et https://b.com')).toBe('https://a.com/x?y=1&z=2')
  })

  it('renvoie null sans lien', () => {
    expect(firstUrl('Bonjour, à demain')).toBeNull()
  })
})

describe('extractPreviewImageUrl', () => {
  it('lit og:image, quel que soit l’ordre des attributs', () => {
    const html = '<head><meta content="https://cdn.a.com/c.jpg" property="og:image"></head>'
    expect(extractPreviewImageUrl(html, 'https://a.com/page')).toBe('https://cdn.a.com/c.jpg')
  })

  it('résout une adresse relative et décode &amp;', () => {
    const html = `<meta property='og:image' content='/img/c.jpg?w=1200&amp;h=630'>`
    expect(extractPreviewImageUrl(html, 'https://a.com/page/x')).toBe('https://a.com/img/c.jpg?w=1200&h=630')
  })

  it('se rabat sur twitter:image', () => {
    const html = '<meta name="twitter:image" content="https://a.com/t.png">'
    expect(extractPreviewImageUrl(html, 'https://a.com')).toBe('https://a.com/t.png')
  })

  it('ignore les schémas non web', () => {
    const html = '<meta property="og:image" content="javascript:alert(1)">'
    expect(extractPreviewImageUrl(html, 'https://a.com')).toBeNull()
  })

  it('renvoie null sans balise image', () => {
    expect(extractPreviewImageUrl('<meta property="og:title" content="Titre">', 'https://a.com')).toBeNull()
  })
})

describe('fetchLinkPreviewImage', () => {
  beforeEach(() => safeFetch.mockReset())

  it('télécharge l’image de partage du premier lien', async () => {
    safeFetch
      .mockResolvedValueOnce(response('text/html; charset=utf-8', '<meta property="og:image" content="/cover.jpg">'))
      .mockResolvedValueOnce(response('image/jpeg', JPEG))
    const image = await fetchLinkPreviewImage('Le lien : https://www.studia.academy/formations/cv')
    expect(image).toEqual({ mimetype: 'image/jpeg', filename: 'apercu.jpg', base64: Buffer.from(JPEG).toString('base64') })
    expect(safeFetch.mock.calls[1][0]).toBe('https://www.studia.academy/cover.jpg')
  })

  it('ne fait aucune requête sans lien ou pour un texte trop long', async () => {
    expect(await fetchLinkPreviewImage('Bonjour')).toBeNull()
    expect(await fetchLinkPreviewImage(`https://a.com ${'x'.repeat(MAX_PREVIEW_CAPTION_LENGTH)}`)).toBeNull()
    expect(safeFetch).not.toHaveBeenCalled()
  })

  it('renvoie null si la page n’a pas d’image', async () => {
    safeFetch.mockResolvedValueOnce(response('text/html', '<title>Sans image</title>'))
    expect(await fetchLinkPreviewImage('https://a.com')).toBeNull()
  })

  it('refuse un fichier qui n’est pas une image', async () => {
    safeFetch
      .mockResolvedValueOnce(response('text/html', '<meta property="og:image" content="https://a.com/x.jpg">'))
      .mockResolvedValueOnce(response('image/jpeg', new TextEncoder().encode('<html>')))
    expect(await fetchLinkPreviewImage('https://a.com')).toBeNull()
  })

  it('ne lève pas si la page est inaccessible ou interdite', async () => {
    safeFetch.mockRejectedValueOnce(new Error('Adresse de destination non autorisée'))
    expect(await fetchLinkPreviewImage('http://169.254.169.254/')).toBeNull()
  })
})
