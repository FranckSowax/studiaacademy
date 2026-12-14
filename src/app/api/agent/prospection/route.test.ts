import { beforeEach, describe, expect, it, vi } from 'vitest'

const service = vi.hoisted(() => ({
  creerProspect: vi.fn(),
  lireProspects: vi.fn(),
  suivreProspect: vi.fn(),
  lireDossierProspection: vi.fn(),
  envoyerEnAttente: vi.fn(),
}))
vi.mock('@/lib/prospection/service', () => service)
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

import { GET, POST } from './route'
import { POST as SUIVI } from './[id]/route'
import { POST as ENVOYER } from './envoyer/route'

const CLE = 'c'.repeat(40)
const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const req = (body?: string, auth: string | null = `Bearer ${CLE}`) =>
  new Request('http://localhost/api/agent/prospection', {
    method: body === undefined ? 'GET' : 'POST',
    body,
    headers: auth ? { authorization: auth } : {},
  })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.AGENT_PROSPECTION_KEY = CLE
  delete process.env.PROSPECTION_ENVOI_AUTO
})

describe('API de l’agent de prospection', () => {
  it('fermée sans clé configurée (503), refusée sans la bonne clé (401), sans rien lire', async () => {
    delete process.env.AGENT_PROSPECTION_KEY
    expect((await GET(req())).status).toBe(503)
    process.env.AGENT_PROSPECTION_KEY = CLE
    expect((await GET(req(undefined, null))).status).toBe(401)
    expect((await POST(req('{}', 'Bearer mauvaise'))).status).toBe(401)
    expect((await SUIVI(req('{}', null), ctx(ID))).status).toBe(401)
    expect((await ENVOYER(req('{}', null))).status).toBe(401)
    expect(service.lireProspects).not.toHaveBeenCalled()
    expect(service.creerProspect).not.toHaveBeenCalled()
  })

  it('liste les prospects avec le mode d’envoi', async () => {
    service.lireProspects.mockResolvedValue([])
    const r = await GET(req())
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ envoi_automatique: true, plafonds_jour: { email: 20, whatsapp: 10 }, prospects: [] })
  })

  it('création : JSON illisible → 400 ; doublon → 409 avec l’identifiant ; succès → 201', async () => {
    expect((await POST(req('pas du json'))).status).toBe(400)
    service.creerProspect.mockResolvedValueOnce({ ok: false, status: 409, error: 'Cette entreprise existe déjà.', id: ID })
    const doublon = await POST(req('{}'))
    expect(doublon.status).toBe(409)
    expect(await doublon.json()).toMatchObject({ id: ID })
    service.creerProspect.mockResolvedValueOnce({ ok: true, id: ID, diagnostic_id: ID, envois: { envoyes: 1, en_attente: 0 } })
    expect((await POST(req('{}'))).status).toBe(201)
    expect(service.creerProspect).toHaveBeenLastCalledWith({}, {}, { type: 'agent' })
  })

  it('suivi : identifiant invalide → 400', async () => {
    expect((await SUIVI(req('{}'), ctx('pas-un-uuid'))).status).toBe(400)
    expect(service.suivreProspect).not.toHaveBeenCalled()
  })

  it('envoi en attente : sans effet quand l’envoi automatique est coupé', async () => {
    process.env.PROSPECTION_ENVOI_AUTO = '0'
    const r = await ENVOYER(req('{}'))
    expect(await r.json()).toMatchObject({ envoyes: 0 })
    expect(service.envoyerEnAttente).not.toHaveBeenCalled()
  })
})
