import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FausseBase } from './fausse-base.test-helper'

const etat = { base: new FausseBase() }
const envois: { numero: string; texte: string }[] = []

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => etat.base.client() }))
vi.mock('@/lib/security/rate-limit', () => ({
  consumeRateLimit: async () => true,
  currentClientIp: async () => '127.0.0.1',
  RATE_LIMITS: {},
}))
vi.mock('@/lib/whatsapp', async (original) => ({
  ...(await original<typeof import('@/lib/whatsapp')>()),
  sendWhatsApp: async (numero: string, texte: string) => {
    envois.push({ numero, texte })
    return true
  },
}))

import { ouvrirEssai, type Essai } from './essais'
import { demanderEssai } from './essais-actions'
import { adresseEssai, estAdresseEssai, etatEssai } from './essais-regles'

const MAINTENANT = new Date('2027-01-10T10:00:00.000Z')
const FIN = '2027-01-11T10:00:00.000Z'
const essai: Essai = {
  id: 'e1', jeton: 'j'.repeat(32), nom: 'Awa Test', telephone: '24174000001', src: null, live_code: 'pc-express',
  debut_le: null, fin_le: null, created_at: MAINTENANT.toISOString(),
}
/** Studia Live qui répond ; `reprendFin` : version qui connaît la durée d'essai. */
const studiaLive = (reprendFin: boolean, status = 200) =>
  vi.fn(async (_url: string, init: { body: string }) => {
    const { acces_jusqua } = JSON.parse(init.body)
    return new Response(JSON.stringify({ url: 'https://live.test/entree?t=abc', ...(reprendFin ? { acces_jusqua } : {}) }), { status })
  })

beforeEach(() => {
  envois.length = 0
  etat.base = new FausseBase({ formateur_essais: [{ ...essai }] })
  vi.stubEnv('STUDIA_LIVE_URL', 'https://live.test')
  vi.stubEnv('STUDIA_LINK_SECRET', 's'.repeat(40))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const client = () => etat.base.client() as unknown as Parameters<typeof ouvrirEssai>[0]
const ligne = () => etat.base.lignes('formateur_essais')[0]

describe('ouverture de l’essai', () => {
  it('part pour 24 h à la première ouverture, sous une adresse propre à l’essai', async () => {
    const appel = studiaLive(true)
    vi.stubGlobal('fetch', appel)
    expect(await ouvrirEssai(client(), essai, MAINTENANT)).toBe('https://live.test/entree?t=abc')
    expect(ligne()).toMatchObject({ debut_le: MAINTENANT.toISOString(), fin_le: FIN })
    expect(JSON.parse(appel.mock.calls[0][1].body)).toMatchObject({ email: 'essai-e1@essai.studia.academy', prenom: 'Awa', acces_jusqua: FIN })
  })
  it('garde la même fin quand on revient, puis se ferme', async () => {
    const appel = studiaLive(true)
    vi.stubGlobal('fetch', appel)
    const commence = { ...essai, debut_le: MAINTENANT.toISOString(), fin_le: FIN }
    await ouvrirEssai(client(), commence, new Date('2027-01-11T09:00:00Z'))
    expect(JSON.parse(appel.mock.calls[0][1].body).acces_jusqua).toBe(FIN)
    expect(await ouvrirEssai(client(), commence, new Date('2027-01-11T10:00:01Z'))).toBeNull()
    expect(appel).toHaveBeenCalledTimes(1)
  })
  it('n’entame pas les 24 h si Studia Live refuse ou ignore la durée', async () => {
    for (const appel of [studiaLive(true, 500), studiaLive(false)]) {
      vi.stubGlobal('fetch', appel)
      expect(await ouvrirEssai(client(), essai, MAINTENANT)).toBeNull()
      expect(ligne().debut_le).toBeNull()
    }
  })
})

describe('demande d’essai', () => {
  it('donne son jeton à un nouveau numéro et lui envoie le lien', async () => {
    const r = await demanderEssai({ nom: 'Marc', telephone: '+241 74 00 00 02', src: 'linkedin' })
    expect(r).toMatchObject({ ok: true, jeton: expect.stringMatching(/^[\w-]{32}$/) })
    expect(envois[0].numero).toBe('24174000002')
  })
  it('ne montre jamais à l’écran l’essai d’un numéro déjà connu', async () => {
    etat.base.erreursInsertion.formateur_essais = { code: '23505' }
    expect(await demanderEssai({ nom: 'Curieux', telephone: '+241 74 00 00 01', src: null })).toEqual({ ok: true, jeton: null })
    expect(envois).toHaveLength(1)
    expect(envois[0]).toMatchObject({ numero: '24174000001', texte: expect.stringContaining(essai.jeton) })
  })
})

it('reconnaît une adresse d’essai et l’état d’un essai', () => {
  expect(estAdresseEssai(adresseEssai('X').toUpperCase())).toBe(true)
  expect(estAdresseEssai('awa@essai.studia.academy.test')).toBe(false)
  expect(etatEssai({ fin_le: null }, MAINTENANT)).toBe('pret')
  expect(etatEssai({ fin_le: FIN }, new Date(FIN))).toBe('termine')
})
