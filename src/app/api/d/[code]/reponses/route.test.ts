import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from '@/lib/diagnostic-ia/pack-generique'

const DEPTS = [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }]
const etat = {
  debit: { ip: true, code: true },
  diagnostic: null as Record<string, unknown> | null,
  enregistre: true,
  /** Nombre de lectures de la base. */
  lectures: 0,
}
const enregistrer = vi.fn<(...a: unknown[]) => Promise<boolean>>(async () => etat.enregistre)

vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { diagnosticReponsePerIp: { limit: 300, windowSeconds: 3600 }, diagnosticReponsePerCode: { limit: 3000, windowSeconds: 86_400 } },
  clientIpFrom: () => '203.0.113.7',
  consumeRateLimit: async (cle: string) => (cle.startsWith('diag-reponse:ip:') ? etat.debit.ip : etat.debit.code),
}))
vi.mock('@/lib/diagnostic-ia/collecte', () => ({ enregistrerReponse: (...a: unknown[]) => enregistrer(...a) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      etat.lectures++
      const requete = { select: () => requete, eq: () => requete, maybeSingle: async () => ({ data: etat.diagnostic, error: null }) }
      return requete
    },
  }),
}))

import { POST } from './route'

const CORPS = {
  v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: 'Technicien', level: 1,
  tasks: [{ id: 'emails', freq: 'jour', dur: 'd22', source: [], pain: [], format: null, audience: [], wish: [] }],
}
const appeler = (corps: unknown, code = 'k7m2xq9d') =>
  POST(new Request(`https://exemple.test/api/d/${code}/reponses`, { method: 'POST', body: typeof corps === 'string' ? corps : JSON.stringify(corps) }), {
    params: Promise.resolve({ code }),
  })

beforeEach(() => {
  etat.debit = { ip: true, code: true }
  etat.diagnostic = { id: 'diag-1', statut: 'publie', fiche: { departements: DEPTS }, config: packGenerique(DEPTS as never) }
  etat.enregistre = true
  etat.lectures = 0
  enregistrer.mockClear()
})

describe('POST /api/d/[code]/reponses', () => {
  it('enregistre une réponse valide', async () => {
    const res = await appeler(CORPS)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(enregistrer).toHaveBeenCalledTimes(1)
    expect(enregistrer.mock.calls[0][1]).toBe('diag-1')
    expect(enregistrer.mock.calls[0][2]).toMatchObject({ total_heures: 84, departement_id: 'maint' })
  })
  it('recalcule les valeurs envoyées par le navigateur et écarte les champs inconnus', async () => {
    const res = await appeler({ ...CORPS, nom: 'Awa Ndong', totalHours: 9999, tasks: [{ ...CORPS.tasks[0], hours: 9999, potential: 1 }] })
    expect(res.status).toBe(200)
    const reponse = enregistrer.mock.calls[0][2] as { total_heures: number; contenu: Record<string, unknown> & { tasks: Record<string, unknown>[] } }
    expect(reponse.total_heures).toBe(84)
    expect(reponse.contenu.totalHours).toBe(84)
    expect(reponse.contenu.tasks[0].hours).toBe(84)
    expect(Object.keys(reponse.contenu)).not.toContain('nom')
  })
  it('répond 404 pour un code malformé ou inconnu', async () => {
    expect((await appeler(CORPS, 'X')).status).toBe(404)
    etat.diagnostic = null
    expect((await appeler(CORPS)).status).toBe(404)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 409 quand le questionnaire n’est pas publié', async () => {
    for (const statut of ['a_valider', 'clos', 'refuse']) {
      etat.diagnostic = { ...etat.diagnostic!, statut }
      expect((await appeler(CORPS)).status).toBe(409)
    }
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 429 au-delà des limites, sans lire la base', async () => {
    etat.debit.ip = false
    expect((await appeler(CORPS)).status).toBe(429)
    etat.debit = { ip: true, code: false }
    expect((await appeler(CORPS)).status).toBe(429)
    expect(etat.lectures).toBe(0)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 413 pour un corps de plus de 30 Ko et 400 pour un JSON illisible ou invalide', async () => {
    expect((await appeler({ ...CORPS, question: 'x'.repeat(31_000) })).status).toBe(413)
    expect((await appeler('{pas du json')).status).toBe(400)
    expect((await appeler({ ...CORPS, dept: 'compta' })).status).toBe(400)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 503 quand la base refuse', async () => {
    etat.enregistre = false
    expect((await appeler(CORPS)).status).toBe(503)
  })
})
