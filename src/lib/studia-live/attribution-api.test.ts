import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attribuerSessionLive, listerToutesSessionsLive } from './attribution-api'

const S1 = '11111111-1111-4111-8111-111111111111'
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

const SESSION = {
  id: S1,
  code: 'NXUPU9',
  titre: 'IA pour les managers',
  formation_code: 'F2',
  formation_label: 'IA au travail',
  date_formation: '2026-12-04',
  statut: 'preparation',
  formateur: { email: 'admin@exemple.test', nom: 'Admin Studia' },
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubEnv('STUDIA_LIVE_URL', 'https://live.test')
  vi.stubEnv('STUDIA_LINK_SECRET', 's'.repeat(40))
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('liste de toutes les sessions', () => {
  it('parcourt les pages et rend toutes les sessions', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ contrat: 1, total: 2, limite: 50, decalage: 0, sessions: [SESSION] }))
      .mockResolvedValueOnce(json({ contrat: 1, total: 2, limite: 50, decalage: 1, sessions: [{ ...SESSION, id: S1.replace(/1/g, '2') }] }))
    const r = await listerToutesSessionsLive()
    expect(r.ok && r.data).toHaveLength(2)
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://live.test/api/integrations/studia-academy/sessions/toutes?limite=50&decalage=0')
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    expect(headers['X-Studia-Signature']).toMatch(/^[0-9a-f]{64}$/)
  })

  it('Studia Live pas à jour : 404 sur la liste → message dédié', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'session_introuvable' }, 404))
    const r = await listerToutesSessionsLive()
    expect(r).toMatchObject({ ok: false, code: 'liste_indisponible' })
    expect(!r.ok && r.message).toMatch(/mis à jour/)
  })

  it('réponse hors contrat ou état inconnu : refusée', async () => {
    fetchMock.mockResolvedValueOnce(json({ contrat: 1, total: 1, sessions: [{ ...SESSION, statut: 'bizarre' }] }))
    expect(await listerToutesSessionsLive()).toMatchObject({ ok: false, code: 'reponse_invalide' })
  })

  it('liste tronquée (plafond de pages atteint) : erreur plutôt qu’une liste partielle', async () => {
    let n = 0
    fetchMock.mockImplementation(async () => {
      n++
      const id = `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`
      return json({ contrat: 1, total: 5000, limite: 50, decalage: n - 1, sessions: [{ ...SESSION, id }] })
    })
    const r = await listerToutesSessionsLive()
    expect(r).toMatchObject({ ok: false, code: 'liste_tronquee' })
    expect(!r.ok && r.message).toMatch(/trop de sessions/)
  })

  it('un identifiant répété d’une page à l’autre n’est gardé qu’une fois', async () => {
    const S2 = S1.replace(/1/g, '2')
    fetchMock
      .mockResolvedValueOnce(json({ contrat: 1, total: 2, sessions: [SESSION] }))
      .mockResolvedValueOnce(json({ contrat: 1, total: 2, sessions: [SESSION, { ...SESSION, id: S2 }] }))
    const r = await listerToutesSessionsLive()
    expect(r.ok && r.data.map((s) => s.id)).toEqual([S1, S2])
  })

  it('date mal formée : ramenée à null', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ contrat: 1, total: 2, sessions: [{ ...SESSION, date_formation: '04/12/2026' }, { ...SESSION, id: S1.replace(/1/g, '2'), date_formation: '2026-12-04T10:00:00Z' }] }),
    )
    const r = await listerToutesSessionsLive()
    expect(r.ok && r.data.map((s) => s.date_formation)).toEqual([null, null])
  })

  it('liaison non configurée : aucun appel', async () => {
    vi.stubEnv('STUDIA_LIVE_URL', '')
    expect(await listerToutesSessionsLive()).toMatchObject({ ok: false, code: 'non_configure' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('attribution', () => {
  it('envoie l’adresse et le prénom, signés, et rend le formateur confirmé', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ contrat: 1, session: { id: S1, statut: 'preparation' }, formateur: { email: 'awa@exemple.test', nom: 'Awa' } }),
    )
    const r = await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })
    expect(r).toEqual({ ok: true, data: { email: 'awa@exemple.test', nom: 'Awa' } })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`https://live.test/api/integrations/studia-academy/sessions/${S1}/formateur`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ session_id: S1, email: 'awa@exemple.test', prenom: 'Awa' })
  })

  it('session_incoherente : refus transmis avec son message', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'session_incoherente' }, 400))
    const r = await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })
    expect(r).toMatchObject({ ok: false, code: 'session_incoherente' })
    expect(!r.ok && r.message).toMatch(/bonne session/)
  })

  it('transmet les refus de Studia Live avec leur message', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'session_verrouillee' }, 409))
    const verrou = await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })
    expect(verrou).toMatchObject({ ok: false, code: 'session_verrouillee' })

    fetchMock.mockResolvedValueOnce(json({ error: 'compte_incompatible' }, 409))
    expect(await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })).toMatchObject({
      ok: false,
      code: 'compte_incompatible',
    })
  })

  it('identifiant invalide : aucun appel', async () => {
    expect(await attribuerSessionLive('pas-un-uuid', { email: 'a@b.test', prenom: 'A' })).toMatchObject({
      ok: false,
      code: 'session_introuvable',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
