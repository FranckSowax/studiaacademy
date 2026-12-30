import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
const runner = vi.hoisted(() => ({ runAllDrips: vi.fn(), runFlux: vi.fn(), diffusionInstalled: vi.fn() }))

const purge = vi.hoisted(() => ({ purgeExpiredLibrary: vi.fn() }))
const concours = vi.hoisted(() => ({ passerSuiviConcours: vi.fn() }))
const alertes = vi.hoisted(() => ({ passerAlertesConcours: vi.fn() }))

vi.mock('@/lib/inbox/library-purge', () => purge)
vi.mock('@/lib/concours/suivi', () => concours)
vi.mock('@/lib/concours/alertes', () => alertes)
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)
vi.mock('@/lib/diffusion/runner', async (original) => ({ ...(await original<object>()), ...runner }))

import { DELETE, GET, POST } from './route'
import { POST as RUN } from './run/route'
import { DELETE as MEDIA_DELETE, GET as MEDIA_GET, PATCH as MEDIA_PATCH, POST as MEDIA_POST } from './media/route'
import { POST as CRON } from '../jobs/diffusion/route'

const req = (url: string, init?: { method?: string; body?: unknown; headers?: Record<string, string> }) =>
  new NextRequest(`http://localhost${url}`, {
    method: init?.method ?? 'GET',
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    headers: init?.headers,
  })

beforeEach(() => {
  vi.clearAllMocks()
  admin.createAdminClient.mockReturnValue({})
})

describe('accès à l’onglet Diffusion', () => {
  it('sans rôle d’équipe (élève, formateur, visiteur) : 403 partout, aucune lecture', async () => {
    identity.getInboxIdentity.mockResolvedValue(null)
    const responses = await Promise.all([
      GET(req('/api/inbox/diffusion')),
      POST(req('/api/inbox/diffusion', { method: 'POST', body: { create: true } })),
      DELETE(req('/api/inbox/diffusion?slot=1', { method: 'DELETE' })),
      RUN(req('/api/inbox/diffusion/run', { method: 'POST', body: { slot: 1 } })),
      MEDIA_GET(),
      MEDIA_POST(req('/api/inbox/diffusion/media', { method: 'POST', body: {} })),
      MEDIA_PATCH(req('/api/inbox/diffusion/media', { method: 'PATCH', body: {} })),
      MEDIA_DELETE(req('/api/inbox/diffusion/media', { method: 'DELETE', body: {} })),
    ])
    expect(responses.map((r) => r.status)).toEqual(Array(8).fill(403))
    expect(admin.createAdminClient).not.toHaveBeenCalled()
  })

  it('agent messagerie : l’accès passe la vérification', async () => {
    identity.getInboxIdentity.mockResolvedValue({ id: 'u1', name: 'Awa', role: 'collab' })
    runner.diffusionInstalled.mockResolvedValue(false)
    const res = await GET(req('/api/inbox/diffusion'))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ installed: false })
  })

  it('publier maintenant : le journal porte le nom de la personne', async () => {
    identity.getInboxIdentity.mockResolvedValue({ id: 'u1', name: 'Awa', role: 'collab' })
    runner.diffusionInstalled.mockResolvedValue(true)
    runner.runFlux.mockResolvedValue({ skipped: 'disabled' })
    await RUN(req('/api/inbox/diffusion/run', { method: 'POST', body: { slot: 2, flux: 'products' } }))
    expect(runner.runFlux).toHaveBeenCalledWith({}, expect.objectContaining({ actor: 'Awa', slot: 2, flux: 'products', force: true }))
  })
})

describe('tâche planifiée', () => {
  it('sans secret configuré : refus ; mauvais secret : 401 ; bon secret : exécution', async () => {
    vi.stubEnv('INBOX_CRON_SECRET', '')
    expect((await CRON(req('/api/inbox/jobs/diffusion', { method: 'POST' }))).status).toBe(503)
    vi.stubEnv('INBOX_CRON_SECRET', 'secret-de-test-assez-long')
    expect((await CRON(req('/api/inbox/jobs/diffusion', { method: 'POST', headers: { authorization: 'Bearer faux' } }))).status).toBe(401)
    runner.runAllDrips.mockResolvedValue([])
    const ok = await CRON(req('/api/inbox/jobs/diffusion', { method: 'POST', headers: { authorization: 'Bearer secret-de-test-assez-long' } }))
    expect(ok.status).toBe(200)
    expect(runner.runAllDrips).toHaveBeenCalledWith({}, expect.objectContaining({ actor: 'cron' }))
    vi.unstubAllEnvs()
  })

  it('nettoie la médiathèque et passe le suivi des concours au passage normal, jamais lors d’un essai, et survit à un échec', async () => {
    vi.stubEnv('INBOX_CRON_SECRET', 'secret-de-test-assez-long')
    runner.runAllDrips.mockResolvedValue([])
    const run = (body?: unknown) =>
      CRON(req('/api/inbox/jobs/diffusion', { method: 'POST', body, headers: { authorization: 'Bearer secret-de-test-assez-long' } }))
    for (const body of [{ dry: true }, { force: true }, { slot: 1 }]) await run(body)
    expect(purge.purgeExpiredLibrary).not.toHaveBeenCalled()
    expect(concours.passerSuiviConcours).not.toHaveBeenCalled()
    expect(alertes.passerAlertesConcours).not.toHaveBeenCalled()
    alertes.passerAlertesConcours.mockResolvedValueOnce({ envoyees: 2, echecs: 0 })
    const bilan = { ouverts: 1, envoyes: 0, echecs: 0, fichiers_supprimes: 0 }
    concours.passerSuiviConcours.mockResolvedValueOnce(bilan)
    purge.purgeExpiredLibrary.mockResolvedValueOnce(4)
    expect(await (await run()).json()).toEqual({ results: [], purged: 4, suivi: bilan, alertes: { envoyees: 2, echecs: 0 } })
    purge.purgeExpiredLibrary.mockRejectedValueOnce(new Error('stockage'))
    concours.passerSuiviConcours.mockRejectedValueOnce(new Error('base'))
    alertes.passerAlertesConcours.mockRejectedValueOnce(new Error('base'))
    const failed = await run()
    expect(failed.status).toBe(200)
    expect(await failed.json()).toEqual({ results: [], purged: null, suivi: null, alertes: null })
    vi.unstubAllEnvs()
  })
})
