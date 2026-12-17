import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendEmailBatch, type EmailMessage } from './send'

const messages: EmailMessage[] = [
  { to: 'awa@x.ga', subject: 'Objet', text: 'Bonjour Awa', headers: { 'List-Unsubscribe': '<https://exemple/d>' } },
  { to: 'bob@x.ga', subject: 'Objet', text: 'Bonjour Bob', html: '<p>Bonjour Bob</p>' },
]
const reponse = (status: number, corps: unknown = {}) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
const appels: { url: string; init: RequestInit }[] = []
let reponses: (() => Response | Promise<Response>)[] = []

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test')
  vi.stubEnv('EMAIL_FROM', 'Studia <equipe@studia.ga>')
  appels.length = 0
  reponses = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    appels.push({ url, init })
    const suivante = reponses.shift()
    if (!suivante) throw new Error('appel inattendu')
    return suivante()
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sendEmailBatch', () => {
  it('envoie tout le lot en un seul appel, avec la clé d’idempotence', async () => {
    reponses = [() => reponse(200, { data: [{ id: 'e1' }, { id: 'e2' }] })]
    expect(await sendEmailBatch(messages, { idempotencyKey: 'relance-1' })).toEqual({ ok: true, acceptes: 2 })
    expect(appels).toHaveLength(1)
    expect(appels[0].url).toBe('https://api.resend.com/emails/batch')
    expect((appels[0].init.headers as Record<string, string>)['Idempotency-Key']).toBe('relance-1')
    const corps = JSON.parse(String(appels[0].init.body))
    expect(corps).toEqual([
      { from: 'Studia <equipe@studia.ga>', to: ['awa@x.ga'], subject: 'Objet', text: 'Bonjour Awa', headers: { 'List-Unsubscribe': '<https://exemple/d>' } },
      { from: 'Studia <equipe@studia.ga>', to: ['bob@x.ga'], subject: 'Objet', text: 'Bonjour Bob', html: '<p>Bonjour Bob</p>' },
    ])
  })
  it('refuse sans appel un lot vide, de plus de 100 messages, ou sans configuration', async () => {
    expect((await sendEmailBatch([])).ok).toBe(false)
    expect((await sendEmailBatch(Array.from({ length: 101 }, () => messages[0]))).ok).toBe(false)
    vi.stubEnv('RESEND_API_KEY', '')
    expect((await sendEmailBatch(messages)).ok).toBe(false)
    expect(appels).toEqual([])
  })
  it('réessaie une fois après un 429 ou une erreur 5xx', async () => {
    vi.useFakeTimers()
    reponses = [() => reponse(429), () => reponse(200, { data: [{ id: 'e1' }, { id: 'e2' }] })]
    const envoi = sendEmailBatch(messages, { idempotencyKey: 'k' })
    await vi.runAllTimersAsync()
    expect(await envoi).toEqual({ ok: true, acceptes: 2 })
    reponses = [() => reponse(502), () => reponse(503)]
    const second = sendEmailBatch(messages, { idempotencyKey: 'k' })
    await vi.runAllTimersAsync()
    expect(await second).toEqual({ ok: false, incertain: false })
    expect(appels).toHaveLength(4)
    // Le nouvel essai garde la même clé : Resend ne renverra pas un lot déjà accepté.
    expect(appels.map((a) => (a.init.headers as Record<string, string>)['Idempotency-Key'])).toEqual(['k', 'k', 'k', 'k'])
  })
  it('ne réessaie pas un refus 4xx, et ne journalise aucune adresse', async () => {
    reponses = [() => reponse(422, { message: 'Invalid `to` field: awa@x.ga' })]
    expect(await sendEmailBatch(messages)).toEqual({ ok: false, incertain: false })
    expect(appels).toHaveLength(1)
    const journal = JSON.stringify(vi.mocked(console.error).mock.calls)
    expect(journal).not.toContain('@')
  })
  it('signale un résultat incertain si la requête n’aboutit pas (délai, réseau)', async () => {
    reponses = [() => Promise.reject(new DOMException('délai', 'TimeoutError'))]
    expect(await sendEmailBatch(messages)).toEqual({ ok: false, incertain: true })
    expect(appels).toHaveLength(1)
  })
})
