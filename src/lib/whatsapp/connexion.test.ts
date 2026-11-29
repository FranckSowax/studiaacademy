import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { demanderCodeLiaison, interpreterSession, libelleStatut, lireEtatWhatsApp, redemarrerSession } from './connexion'

describe('interpreterSession', () => {
  it('lit le statut et le numéro relié', () => {
    expect(interpreterSession({ status: 'WORKING', me: { id: '24107670158@c.us' } })).toEqual({ statut: 'WORKING', numero: '24107670158' })
    expect(interpreterSession({ status: 'WORKING', me: { id: '24107670158:12@s.whatsapp.net' } }).numero).toBe('24107670158')
    expect(interpreterSession({ status: 'SCAN_QR_CODE', me: null })).toEqual({ statut: 'SCAN_QR_CODE', numero: null })
  })

  it('reste prudent devant une réponse inattendue', () => {
    for (const brut of [null, 'texte', {}, { status: 'AUTRE' }]) expect(interpreterSession(brut).statut).toBe('INCONNU')
  })

  it('donne un libellé à chaque statut', () => {
    for (const s of ['STOPPED', 'STARTING', 'SCAN_QR_CODE', 'WORKING', 'FAILED', 'INCONNU'] as const) {
      expect(libelleStatut(s).length).toBeGreaterThan(10)
    }
  })
})

describe('appels à WAHA', () => {
  const appels: { url: string; init: RequestInit }[] = []
  let reponses: Response[] = []

  beforeEach(() => {
    appels.length = 0
    vi.stubEnv('WAHA_BASE_URL', 'https://waha.internal/')
    vi.stubEnv('WAHA_API_KEY', 'cle-de-test')
    vi.stubEnv('WAHA_SESSION', 'StudiaAcademy')
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      appels.push({ url, init })
      return reponses.shift() ?? new Response('{}', { status: 500 })
    }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('sans configuration, ne contacte pas WAHA', async () => {
    vi.stubEnv('WAHA_API_KEY', '')
    expect(await lireEtatWhatsApp()).toMatchObject({ configure: false, statut: 'INCONNU', qr: null })
    expect(appels).toHaveLength(0)
  })

  it('session connectée : pas de QR demandé', async () => {
    reponses = [Response.json({ status: 'WORKING', me: { id: '24107670158@c.us' } })]
    expect(await lireEtatWhatsApp()).toMatchObject({ configure: true, statut: 'WORKING', numero: '24107670158', qr: null, erreur: null })
    expect(appels.map((a) => a.url)).toEqual(['https://waha.internal/api/sessions/StudiaAcademy'])
    expect((appels[0].init.headers as Record<string, string>)['X-Api-Key']).toBe('cle-de-test')
  })

  it('session en attente : renvoie le QR en image, sans jamais renvoyer la clé', async () => {
    reponses = [
      Response.json({ status: 'SCAN_QR_CODE' }),
      new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }),
    ]
    const etat = await lireEtatWhatsApp()
    expect(etat.qr).toBe('data:image/png;base64,AQID')
    expect(appels[1].url).toBe('https://waha.internal/api/StudiaAcademy/auth/qr?format=image')
    expect(JSON.stringify(etat)).not.toContain('cle-de-test')
  })

  it('WAHA en erreur ou injoignable : message clair, pas d’exception', async () => {
    reponses = [new Response('non', { status: 401 })]
    expect((await lireEtatWhatsApp()).erreur).toBe('WAHA a répondu 401.')
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('réseau') }))
    expect((await lireEtatWhatsApp()).erreur).toBe('WAHA est injoignable pour le moment.')
  })

  it('redémarre, ou démarre si le redémarrage est refusé', async () => {
    reponses = [new Response('', { status: 422 }), new Response('{}', { status: 201 })]
    expect(await redemarrerSession()).toEqual({ ok: true })
    expect(appels.map((a) => `${a.init.method} ${a.url.replace('https://waha.internal', '')}`)).toEqual([
      'POST /api/sessions/StudiaAcademy/restart',
      'POST /api/sessions/StudiaAcademy/start',
    ])
  })

  it('code de liaison : numéro normalisé, numéro invalide refusé sans appel', async () => {
    expect(await demanderCodeLiaison('abc')).toEqual({ ok: false, erreur: 'Numéro de téléphone invalide.' })
    expect(appels).toHaveLength(0)
    reponses = [Response.json({ code: 'ABCD-EFGH' })]
    expect(await demanderCodeLiaison('07 67 01 58')).toEqual({ ok: true, code: 'ABCD-EFGH' })
    expect(appels[0].init.body).toBe(JSON.stringify({ phoneNumber: '24107670158' }))
  })
})
