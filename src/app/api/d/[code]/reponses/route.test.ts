import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from '@/lib/diagnostic-ia/pack-generique'

const DEPTS = [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }]
const etat = {
  debit: { ip: true, code: true },
  diagnostic: null as Record<string, unknown> | null,
  enregistre: true,
  /** Nombre de lectures de la base. */
  lectures: 0,
  /** Clés de quota consommées, dans l'ordre. */
  quotas: [] as string[],
}
const QUOTA_IP = 'diag-reponse:ip:203.0.113.7'
const QUOTA_CODE = 'diag-reponse:code:k7m2xq9d'
const enregistrer = vi.fn<(...a: unknown[]) => Promise<boolean>>(async () => etat.enregistre)

vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { diagnosticReponsePerIp: { limit: 300, windowSeconds: 3600 }, diagnosticReponsePerCode: { limit: 3000, windowSeconds: 86_400 } },
  clientIpFrom: () => '203.0.113.7',
  consumeRateLimit: async (cle: string) => {
    etat.quotas.push(cle)
    return cle.startsWith('diag-reponse:ip:') ? etat.debit.ip : etat.debit.code
  },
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
const appeler = (corps: unknown, code = 'k7m2xq9d', entetes: Record<string, string> = {}) =>
  POST(
    new Request(`https://exemple.test/api/d/${code}/reponses`, {
      method: 'POST', headers: entetes, body: typeof corps === 'string' ? corps : JSON.stringify(corps),
    }),
    { params: Promise.resolve({ code }) },
  )

/** Requête dont le corps arrive en flux, avec l'en-tête `Content-Length` voulu (ou aucun). */
function appelerEnFlux(texte: string, contentLength: string | null) {
  const octets = new TextEncoder().encode(texte)
  const corps = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < octets.length; i += 8192) c.enqueue(octets.slice(i, i + 8192))
      c.close()
    },
  })
  const requete = { headers: new Headers(contentLength === null ? {} : { 'content-length': contentLength }), body: corps } as unknown as Request
  return POST(requete, { params: Promise.resolve({ code: 'k7m2xq9d' }) })
}

beforeEach(() => {
  etat.debit = { ip: true, code: true }
  etat.diagnostic = { id: 'diag-1', statut: 'publie', fiche: { nom: 'Brasserie du Nord', departements: DEPTS }, config: packGenerique(DEPTS as never) }
  etat.enregistre = true
  etat.lectures = 0
  etat.quotas = []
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
  it('répond 429 au-delà de la limite par adresse, sans lire le corps ni la base', async () => {
    etat.debit.ip = false
    expect((await appeler(CORPS)).status).toBe(429)
    expect(etat.lectures).toBe(0)
    expect(etat.quotas).toEqual([QUOTA_IP])
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 429 au-delà de la limite par questionnaire, sans rien enregistrer', async () => {
    etat.debit = { ip: true, code: false }
    expect((await appeler(CORPS)).status).toBe(429)
    expect(etat.quotas).toEqual([QUOTA_IP, QUOTA_CODE])
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('consomme le quota par adresse d’abord, celui du questionnaire juste avant d’enregistrer', async () => {
    enregistrer.mockImplementationOnce(async () => {
      expect(etat.quotas).toEqual([QUOTA_IP, QUOTA_CODE])
      return true
    })
    expect((await appeler(CORPS)).status).toBe(200)
    expect(etat.quotas).toEqual([QUOTA_IP, QUOTA_CODE])
  })
  it('ne touche jamais au quota du questionnaire pour un corps vide, illisible ou invalide, même répété', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await appeler('')).status).toBe(400)
      expect((await appeler('{pas du json')).status).toBe(400)
      expect((await appeler({ ...CORPS, dept: 'compta' })).status).toBe(400)
      expect((await appeler({ ...CORPS, question: 'x'.repeat(31_000) })).status).toBe(413)
    }
    expect(etat.quotas).toHaveLength(20)
    expect(etat.quotas.every((cle) => cle === QUOTA_IP)).toBe(true)
  })
  it('ne touche pas au quota du questionnaire pour un code inconnu, non publié ou sans catalogue', async () => {
    etat.diagnostic = null
    expect((await appeler(CORPS)).status).toBe(404)
    etat.diagnostic = { id: 'diag-1', statut: 'clos', fiche: { nom: 'Brasserie du Nord', departements: DEPTS }, config: packGenerique(DEPTS as never) }
    expect((await appeler(CORPS)).status).toBe(409)
    etat.diagnostic = { ...etat.diagnostic, statut: 'publie', config: null }
    expect((await appeler(CORPS)).status).toBe(409)
    expect(etat.quotas.every((cle) => cle === QUOTA_IP)).toBe(true)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 413 pour un corps de plus de 30 Ko et 400 pour un JSON illisible ou invalide', async () => {
    expect((await appeler({ ...CORPS, question: 'x'.repeat(31_000) })).status).toBe(413)
    expect((await appeler('{pas du json')).status).toBe(400)
    expect((await appeler({ ...CORPS, dept: 'compta' })).status).toBe(400)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('mesure le corps en octets : 16 000 caractères accentués dépassent 30 000 octets', async () => {
    const texte = JSON.stringify({ ...CORPS, question: 'é'.repeat(16_000) })
    expect(texte.length).toBeLessThan(30_000)
    expect((await appeler(texte)).status).toBe(413)
    expect(etat.lectures).toBe(0)
  })
  it('répond 413 dès un Content-Length trop grand, et malgré un Content-Length menteur ou absent', async () => {
    const gros = JSON.stringify({ ...CORPS, question: 'x'.repeat(40_000) })
    expect((await appelerEnFlux(JSON.stringify(CORPS), '30001')).status).toBe(413)
    expect((await appelerEnFlux(gros, '120')).status).toBe(413)
    expect((await appelerEnFlux(gros, null)).status).toBe(413)
    expect(etat.lectures).toBe(0)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('accepte un corps en flux sans Content-Length quand il tient sous la borne', async () => {
    expect((await appelerEnFlux(JSON.stringify(CORPS), null)).status).toBe(200)
  })
  it('traite une fiche de forme inattendue comme un questionnaire fermé, sans exception', async () => {
    for (const fiche of [null, 'texte', {}, { nom: 'X' }, { nom: 'X', departements: 'maint' }, { nom: 'X', departements: [{ id: 'maint' }] }, { nom: 3, departements: DEPTS }]) {
      etat.diagnostic = { ...etat.diagnostic!, fiche }
      expect((await appeler(CORPS)).status).toBe(409)
    }
    expect(etat.quotas.every((cle) => cle === QUOTA_IP)).toBe(true)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 503 quand la base refuse', async () => {
    etat.enregistre = false
    expect((await appeler(CORPS)).status).toBe(503)
  })
})
