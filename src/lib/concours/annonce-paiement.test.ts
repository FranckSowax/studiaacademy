import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { annoncerPaiementConcours, messagePaiement } from './annonce-paiement'

const GROUPE = '120363000000000001@g.us'
const PAIEMENT = { cible_type: 'concours_inscription', cible_id: 'dem-1', montant: 75_000 }
const DEMANDE = { besoin: 'preparation', parcours: 'intensif', concours: { intitule: 'Concours BEAC', famille: 'concours_emploi' } }

type Client = Parameters<typeof annoncerPaiementConcours>[0]
const client = (data: unknown, error: unknown = null) => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data, error }) }
  return { from: () => q } as unknown as Client
}

describe('annoncerPaiementConcours', () => {
  const envois: { url: string; corps: { chatId: string; text: string } }[] = []
  let reponses: (Response | Error)[] = []

  beforeEach(() => {
    envois.length = 0
    reponses = []
    vi.stubEnv('WAHA_BASE_URL', 'https://waha.internal')
    vi.stubEnv('WAHA_API_KEY', 'cle-de-test')
    vi.stubEnv('MARKETING_VALIDATION_WHATSAPP', GROUPE)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      envois.push({ url, corps: JSON.parse(String(init.body)) })
      const r = reponses.shift() ?? Response.json({ id: 'm' })
      if (r instanceof Error) throw r
      return r
    }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('annonce une préparation payée dans le groupe', async () => {
    expect(await annoncerPaiementConcours(client(DEMANDE), PAIEMENT)).toBe(true)
    expect(envois).toHaveLength(1)
    expect(envois[0].url).toBe('https://waha.internal/api/sendText')
    expect(envois[0].corps.chatId).toBe(GROUPE)
    expect(envois[0].corps.text).toContain('Concours BEAC')
    expect(envois[0].corps.text).toContain('Parcours intensif')
    expect(envois[0].corps.text.replace(/\s/g, ' ')).toContain('75 000 FCFA')
  })

  it('aide à l’inscription seule : pas de formule de préparation', async () => {
    await annoncerPaiementConcours(client({ ...DEMANDE, besoin: 'inscription' }), PAIEMENT)
    expect(envois[0].corps.text).not.toContain('Parcours')
  })

  it('catalogue : annonce une préparation, ignore une autre formation', async () => {
    const p = { ...PAIEMENT, cible_type: 'formation_enrollment' }
    expect(await annoncerPaiementConcours(client({ formations: { titre: 'Excel', type_formation: 'formation_courte' } }), p)).toBe(false)
    expect(envois).toHaveLength(0)
    expect(await annoncerPaiementConcours(client({ formations: { titre: 'Prépa TCF', type_formation: 'preparation_concours' } }), p)).toBe(true)
    expect(envois[0].corps.text).toContain('Prépa TCF')
  })

  it('ignore les cadeaux et les événements', async () => {
    for (const cible_type of ['cadeau', 'presentiel_reservation']) {
      expect(await annoncerPaiementConcours(client(DEMANDE), { ...PAIEMENT, cible_type })).toBe(false)
    }
    expect(envois).toHaveLength(0)
  })

  it('refus de WhatsApp : un second essai, pas plus', async () => {
    reponses = [new Response('', { status: 500 })]
    expect(await annoncerPaiementConcours(client(DEMANDE), PAIEMENT, 0)).toBe(true)
    expect(envois).toHaveLength(2)
    reponses = [new Response('', { status: 500 }), new Response('', { status: 500 })]
    expect(await annoncerPaiementConcours(client(DEMANDE), PAIEMENT, 0)).toBe(false)
    expect(envois).toHaveLength(4)
  })

  it('sans réponse de WhatsApp : pas de second envoi, pas d’exception', async () => {
    reponses = [new Error('timeout')]
    expect(await annoncerPaiementConcours(client(DEMANDE), PAIEMENT, 0)).toBe(false)
    expect(envois).toHaveLength(1)
  })

  it('groupe absent, ou numéro à la place d’un groupe : rien ne part', async () => {
    for (const v of ['', '+241 77 00 00 00']) {
      vi.stubEnv('MARKETING_VALIDATION_WHATSAPP', v)
      expect(await annoncerPaiementConcours(client(DEMANDE), PAIEMENT)).toBe(false)
    }
    expect(envois).toHaveLength(0)
  })

  it('erreur de base : pas d’exception', async () => {
    expect(await annoncerPaiementConcours(client(null, { code: '42703' }), PAIEMENT)).toBe(false)
  })
})

describe('messagePaiement', () => {
  it('omet la formule inconnue', () => {
    expect(messagePaiement({ intitule: 'Prépa', formule: null, montant: 10_000 }).split('\n')).toHaveLength(3)
  })
})
