import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ancienNumeroGabon, isValidPhone, normalizePhone, sendWhatsApp, toChatId, trouverAutreChat } from './index'
import { isFreshEvent, verifyWahaSignature } from './webhook'

describe('normalizePhone / isValidPhone', () => {
  it.each([
    // Numéro gabonais à 9 chiffres : le 0 national tombe à l'international
    ['077 67 01 58', '24177670158'],
    ['(077) 12-34-56', '24177123456'],
    ['+241 077 67 01 58', '24177670158'],
    ['00241 077 67 01 58', '24177670158'],
    ['241077670158', '24177670158'],
    ['+241 77 67 01 58', '24177670158'],
    ['24177670158', '24177670158'],
    ['77 67 01 58', '24177670158'],
    // Ancien numéro à 8 chiffres : inchangé
    ['07 67 01 58', '24107670158'],
    ['06 12 34 56', '24106123456'],
    ['+241 07 67 01 58', '24107670158'],
    ['24107670158', '24107670158'],
    // Numéro étranger complet : inchangé
    ['+33 6 12 34 56 78', '33612345678'],
  ])('%s → %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected)
    expect(isValidPhone(normalizePhone(raw))).toBe(true)
  })

  it('rejette un numéro non numérique', () => {
    expect(isValidPhone(normalizePhone('abc'))).toBe(false)
  })

  it('construit un chatId WAHA', () => {
    expect(toChatId('07 67 01 58')).toBe('24107670158@c.us')
  })
})

describe('sendWhatsApp', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('WAHA_BASE_URL', 'https://waha.internal/')
    vi.stubEnv('WAHA_API_KEY', 'test-key')
    vi.stubEnv('WAHA_SESSION', '')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it("appelle /api/sendText avec la clé et la session par défaut", async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 201 }))
    await expect(sendWhatsApp('077123456', 'Bonjour')).resolves.toBe(true)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://waha.internal/api/sendText')
    expect(init.headers['X-Api-Key']).toBe('test-key')
    expect(JSON.parse(init.body)).toEqual({
      session: 'default',
      chatId: '24177123456@c.us',
      text: 'Bonjour',
    })
  })

  it('retourne false sans lever si WAHA répond une erreur', async () => {
    fetchMock.mockResolvedValueOnce(new Response('down', { status: 500 }))
    await expect(sendWhatsApp('077123456', 'x')).resolves.toBe(false)
  })

  const existe = (chatId: string) => new Response(JSON.stringify({ numberExists: true, chatId }), { status: 200 })
  const absent = () => new Response(JSON.stringify({ numberExists: false }), { status: 200 })

  it("renvoie à l'ancien numéro quand seul celui-ci a un compte WhatsApp", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('down', { status: 500 }))
      .mockResolvedValueOnce(absent())
      .mockResolvedValueOnce(existe('123@lid'))
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))
    await expect(sendWhatsApp('077 12 34 56', 'x')).resolves.toBe(true)
    expect(fetchMock.mock.calls[1][0]).toContain('phone=24177123456')
    expect(fetchMock.mock.calls[2][0]).toContain('phone=24107123456')
    expect(JSON.parse(fetchMock.mock.calls[3][1].body).chatId).toBe('123@lid')
  })

  it("premier message refusé (« No LID for user ») : renvoie à l'adresse donnée par WhatsApp", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('No LID for user', { status: 500 }))
      .mockResolvedValueOnce(existe('987@lid'))
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))
    await expect(sendWhatsApp('077 12 34 56', 'x')).resolves.toBe(true)
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).chatId).toBe('987@lid')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('même adresse : un seul nouvel essai, et seulement si WhatsApp ne la connaissait pas', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('No LID for user', { status: 500 }))
      .mockResolvedValueOnce(existe('24177123456@c.us'))
      .mockResolvedValueOnce(new Response('No LID for user', { status: 500 }))
    await expect(sendWhatsApp('077 12 34 56', 'x')).resolves.toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    fetchMock.mockReset()
    fetchMock
      .mockResolvedValueOnce(new Response('down', { status: 500 }))
      .mockResolvedValueOnce(existe('24177123456@c.us'))
    await expect(sendWhatsApp('077 12 34 56', 'x')).resolves.toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('garde le numéro que WhatsApp connaît au compte', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ numberExists: true, chatId: '987@lid', pn: '24107123456@c.us' }), { status: 200 }),
    )
    await expect(trouverAutreChat('24177123456@c.us')).resolves.toEqual({ chatId: '987@lid', phone: '24107123456' })
    fetchMock.mockResolvedValueOnce(existe('24107123456@c.us'))
    await expect(trouverAutreChat('24177123456@c.us')).resolves.toEqual({
      chatId: '24107123456@c.us',
      phone: '24107123456',
    })
  })

  it("aucun second envoi sans autre adresse, sans compte ou si WhatsApp ne répond pas", async () => {
    fetchMock.mockResolvedValueOnce(existe('24177123456@c.us'))
    await expect(trouverAutreChat('24177123456@c.us')).resolves.toBeNull()
    fetchMock.mockResolvedValueOnce(absent()).mockResolvedValueOnce(absent())
    await expect(trouverAutreChat('24177123456@c.us')).resolves.toBeNull()
    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(new Response('down', { status: 500 }))
    await expect(trouverAutreChat('24177123456@c.us')).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['24166622976', '24106622976'],
    ['24177670158', '24107670158'],
    ['24162123456', '24102123456'],
    ['24174123456', '24104123456'],
    ['24176123456', null],
    ['24107670158', null],
    ['33612345678', null],
  ])('ancienne écriture de %s : %s', (numero, attendu) => {
    expect(ancienNumeroGabon(numero)).toBe(attendu)
  })

  it("n'appelle pas WAHA pour un numéro invalide", async () => {
    await expect(sendWhatsApp('abc', 'x')).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("n'appelle pas WAHA si la configuration est absente", async () => {
    vi.stubEnv('WAHA_API_KEY', '')
    await expect(sendWhatsApp('077123456', 'x')).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('verifyWahaSignature', () => {
  it("valide l'exemple de la documentation WAHA", () => {
    const body = '{"event":"message","session":"default","engine":"WEBJS"}'
    const sig =
      '208f8a55dde9e05519e898b10b89bf0d0b3b0fdf11fdbf09b6b90476301b98d8097c462b2b17a6ce93b6b47a136cf2e78a33a63f6752c2c1631777076153fa89'
    expect(verifyWahaSignature(body, sig, 'sha512', 'my-secret-key')).toBe(true)
  })

  it('refuse une signature fausse, absente ou un autre algorithme', () => {
    const body = '{"a":1}'
    const sig = createHmac('sha512', 'k').update(body).digest('hex')
    expect(verifyWahaSignature(body, sig, 'sha512', 'autre')).toBe(false)
    expect(verifyWahaSignature(body, null, 'sha512', 'k')).toBe(false)
    expect(verifyWahaSignature(body, sig, 'sha256', 'k')).toBe(false)
    expect(verifyWahaSignature(body + ' ', sig, 'sha512', 'k')).toBe(false)
  })
})

describe('isFreshEvent', () => {
  const now = 1_760_000_000_000
  it('accepte un événement récent', () => {
    expect(isFreshEvent({ timestamp: now - 60_000 }, now)).toBe(true)
  })
  it('refuse un événement rejoué trop tard ou daté du futur', () => {
    expect(isFreshEvent({ timestamp: now - 10 * 60_000 }, now)).toBe(false)
    expect(isFreshEvent({ timestamp: now + 10 * 60_000 }, now)).toBe(false)
  })
  it('refuse un corps qui n’est pas un objet', () => {
    expect(isFreshEvent(null, now)).toBe(false)
  })
})
