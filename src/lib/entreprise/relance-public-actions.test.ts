import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RELANCE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const RESPONSABLE = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const JETON = genererJeton()
const quota = { ouvert: true }

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))
vi.mock('@/lib/security/rate-limit', () => ({
  consumeRateLimit: async () => quota.ouvert,
  currentClientIp: async () => '203.0.113.7',
}))

const { seDesinscrire } = await import('./relance-public-actions')

beforeEach(() => {
  quota.ouvert = true
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE }],
    company_profiles: [{ id: ENTREPRISE, nom_entreprise: 'Sobraga', responsable_id: RESPONSABLE }],
    profiles: [{ id: RESPONSABLE, email: 'responsable@studia.ga' }],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_empreinte: null }],
    formation_ressources: [],
    formation_relances: [{ id: RELANCE, espace_id: ESPACE, created_at: new Date().toISOString() }],
    formation_relance_destinataires: [
      { id: 'd1', relance_id: RELANCE, prenom: 'Awa', email: 'awa@x.ga', jeton_empreinte: empreinteJeton(JETON), envoye: true, reponse: null },
    ],
    formation_desinscriptions: [],
  })
})

describe('seDesinscrire', () => {
  it('inscrit l’adresse une seule fois dans la liste des désinscrits', async () => {
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(base.tables.formation_desinscriptions.map((d) => d.email)).toEqual(['awa@x.ga'])
  })
  it('refuse un jeton inconnu ou un quota dépassé', async () => {
    expect((await seDesinscrire(genererJeton())).ok).toBe(false)
    quota.ouvert = false
    expect((await seDesinscrire(JETON)).ok).toBe(false)
  })
  it('reste possible avec un lien de plus de 60 jours ou un espace dépublié', async () => {
    base.tables.formation_relances[0].created_at = new Date(Date.now() - 200 * 86_400_000).toISOString()
    base.tables.formation_espaces[0].publie = false
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(base.tables.formation_desinscriptions.map((d) => d.email)).toEqual(['awa@x.ga'])
  })
})
