import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const AWA = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const PAUL = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f61'
const RESPONSABLE = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f62'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const TACHE = { intitule: 'Compte rendu', frequence: 'semaine', minutes_avant: 60 }

const etat = { user: null as { id: string; email: string; user_metadata?: { full_name?: string } } | null }
const envois: { to: string; text: string }[] = []

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: etat.user } }) } }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({ consumeRateLimit: async () => true }))
vi.mock('@/lib/email/send', () => ({
  sendEmail: async (m: { to: string; text: string }) => {
    envois.push(m)
    return true
  },
}))

const { ajouterTache, enregistrerPoint, lireMesSuivis, retirerTache } = await import('./suivi-actions')
const { lireSuivisAdmin, purgerSuivisAnciens, MIGRATION_SUIVI } = await import('./suivi-acces')

const taches = () => base.tables.formation_suivi_taches
const points = () => base.tables.formation_suivi_points

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-28T10:00:00Z'), toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  envois.length = 0
  etat.user = { id: AWA, email: 'awa@x.ga', user_metadata: { full_name: 'Awa Test' } }
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: LIVE }],
    company_profiles: [{ id: ENTREPRISE, nom_entreprise: 'Entreprise', responsable_id: RESPONSABLE }],
    company_diagnostics: [],
    profiles: [{ id: RESPONSABLE, email: 'responsable@studia.ga' }, { id: AWA, full_name: 'Awa Test', email: 'awa@x.ga' }],
    live_sessions_suivi: [{ live_session_id: LIVE, code: 'ABC123', titre: 'Atelier IA', date_formation: '2026-11-20', donnees: null }],
    live_participations: [{ id: 'p1', user_id: AWA, session_code: 'ABC123', score: 100 }],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true }],
    formation_ressources: [],
    formation_suivi_taches: [],
    formation_suivi_points: [],
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('accès', () => {
  it('refuse sans connexion, à un compte étranger à la formation, et sur un espace non publié', async () => {
    etat.user = null
    expect((await ajouterTache(ESPACE, TACHE)).ok).toBe(false)
    etat.user = { id: PAUL, email: 'paul@x.ga' }
    expect((await ajouterTache(ESPACE, TACHE)).ok).toBe(false)
    etat.user = { id: AWA, email: 'awa@x.ga' }
    base.tables.formation_espaces[0].publie = false
    expect((await ajouterTache(ESPACE, TACHE)).ok).toBe(false)
    expect(taches()).toEqual([])
  })
  it('ne laisse pas toucher aux tâches d’un autre participant', async () => {
    base.tables.live_participations.push({ id: 'p2', user_id: PAUL, session_code: 'ABC123', score: 1 })
    await ajouterTache(ESPACE, TACHE)
    const id = String(taches()[0].id)
    etat.user = { id: PAUL, email: 'paul@x.ga' }
    await retirerTache(ESPACE, id)
    expect((await enregistrerPoint(ESPACE, id, { usage_ia: 'souvent', minutes: 10 })).ok).toBe(false)
    expect(taches()).toHaveLength(1)
    expect(points()).toEqual([])
  })
})

describe('tâches', () => {
  it('en garde trois au plus et réutilise la place libérée', async () => {
    for (let i = 0; i < 3; i++) expect(await ajouterTache(ESPACE, TACHE)).toEqual({ ok: true })
    expect((await ajouterTache(ESPACE, TACHE)).ok).toBe(false)
    await retirerTache(ESPACE, String(taches()[1].id))
    expect(await ajouterTache(ESPACE, TACHE)).toEqual({ ok: true })
    expect(taches().map((t) => t.rang).sort()).toEqual([1, 2, 3])
  })
})

describe('points', () => {
  it('enregistre puis modifie le point de l’échéance en cours, sans suivre le navigateur', async () => {
    await ajouterTache(ESPACE, TACHE)
    const id = String(taches()[0].id)
    expect(await enregistrerPoint(ESPACE, id, { usage_ia: 'parfois', minutes: 30, echeance_jours: 90 })).toEqual({ ok: true })
    expect(await enregistrerPoint(ESPACE, id, { usage_ia: 'souvent', minutes: 15 })).toEqual({ ok: true })
    expect(points()).toHaveLength(1)
    expect(points()[0]).toMatchObject({ echeance_jours: 30, minutes: 15, usage_ia: 'souvent' })
    vi.setSystemTime(Date.parse('2027-02-20T10:00:00Z'))
    await enregistrerPoint(ESPACE, id, { usage_ia: 'souvent', minutes: 10 })
    expect(points().map((p) => p.echeance_jours)).toEqual([30, 90])
  })
  it('reste fermé avant le premier mois', async () => {
    vi.setSystemTime(Date.parse('2026-12-01T10:00:00Z'))
    await ajouterTache(ESPACE, TACHE)
    expect((await enregistrerPoint(ESPACE, String(taches()[0].id), { usage_ia: 'souvent', minutes: 10 })).ok).toBe(false)
  })
  it('prévient le responsable au premier blocage seulement', async () => {
    await ajouterTache(ESPACE, TACHE)
    const id = String(taches()[0].id)
    await enregistrerPoint(ESPACE, id, { usage_ia: 'jamais', minutes: 60, blocage: 'Je ne trouve pas Copilot' })
    await enregistrerPoint(ESPACE, id, { usage_ia: 'jamais', minutes: 60, blocage: 'Toujours pas' })
    expect(envois).toHaveLength(1)
    expect(envois[0].to).toBe('responsable@studia.ga')
    expect(envois[0].text).toContain('Je ne trouve pas Copilot')
  })
})

describe('lectures', () => {
  it('résume le suivi pour le tableau de bord', async () => {
    expect(await lireMesSuivis()).toEqual([{ espaceId: ESPACE, titre: 'Atelier IA', taches: 0, faits: 0, echeance: 'à 1 mois' }])
    await ajouterTache(ESPACE, TACHE)
    await enregistrerPoint(ESPACE, String(taches()[0].id), { usage_ia: 'souvent', minutes: 15 })
    expect((await lireMesSuivis())[0]).toMatchObject({ taches: 1, faits: 1 })
  })
  it('donne à l’admin la liste nominative, ou la migration à appliquer', async () => {
    await ajouterTache(ESPACE, TACHE)
    const espaces = [{ id: ESPACE }] as never
    const s = (await lireSuivisAdmin(fauxClientService() as never, espaces))[ESPACE]
    expect(s).toMatchObject({ erreur: null, resume: { personnes: 1 }, personnes: [{ nom: 'Awa Test' }] })
    base.erreurs.formation_suivi_taches = { select: { code: '42P01' } }
    expect((await lireSuivisAdmin(fauxClientService() as never, espaces))[ESPACE].erreur).toBe(MIGRATION_SUIVI)
  })
  it('efface les suivis de plus de 12 mois', async () => {
    taches().push({ id: 'vieux', created_at: '2025-01-01T00:00:00Z' }, { id: 'neuf', created_at: '2026-12-01T00:00:00Z' })
    expect(await purgerSuivisAnciens(fauxClientService() as never, Date.now())).toBe(1)
    expect(taches().map((t) => t.id)).toEqual(['neuf'])
  })
})
