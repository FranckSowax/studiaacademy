import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RELANCE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const RESPONSABLE = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const JETON = genererJeton()
const envois: { to: string; text: string }[] = []
const quota = { ouvert: true }

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))
vi.mock('@/lib/email/send', () => ({
  isEmailConfigured: () => true,
  sendEmail: async (m: { to: string; text: string }) => {
    envois.push(m)
    return true
  },
}))
vi.mock('@/lib/security/rate-limit', () => ({
  consumeRateLimit: async () => quota.ouvert,
  currentClientIp: async () => '203.0.113.7',
}))

const { repondreRelance, seDesinscrire } = await import('./relance-public-actions')

beforeEach(() => {
  envois.length = 0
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

describe('repondreRelance', () => {
  it('enregistre la réponse, les temps et la question', async () => {
    const r = await repondreRelance(JETON, { reponse: 'fait', tache: 'Compte rendu', temps_avant_min: 45, temps_apres_min: 5, question_clinique: 'Et pour Excel ?' })
    expect(r).toEqual({ ok: true })
    expect(base.tables.formation_relance_destinataires[0]).toMatchObject({
      reponse: 'fait', tache: 'Compte rendu', temps_avant_min: 45, temps_apres_min: 5, question_clinique: 'Et pour Excel ?',
    })
    expect(base.tables.formation_relance_destinataires[0].repondu_le).toBeTruthy()
    expect(envois).toEqual([])
  })
  it('prévient le responsable du dossier d’une demande d’aide, une seule fois', async () => {
    await repondreRelance(JETON, { reponse: 'aide', tache: 'Je ne trouve pas Copilot' })
    await repondreRelance(JETON, { reponse: 'aide', tache: 'Toujours pas' })
    expect(envois).toHaveLength(1)
    expect(envois[0].to).toBe('responsable@studia.ga')
    expect(envois[0].text).toContain('Awa')
  })
  it('ne prévient qu’une fois, même après un changement d’avis (aide, pas encore, aide)', async () => {
    await repondreRelance(JETON, { reponse: 'aide', tache: 'Bloqué' })
    await repondreRelance(JETON, { reponse: 'pas_encore' })
    await repondreRelance(JETON, { reponse: 'aide', tache: 'Encore bloqué' })
    expect(envois).toHaveLength(1)
    expect(base.tables.formation_relance_destinataires[0].aide_signalee_le).toBeTruthy()
  })
  it('journalise, sans donnée personnelle, une demande d’aide sans responsable de dossier', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    base.tables.company_profiles[0].responsable_id = null
    expect(await repondreRelance(JETON, { reponse: 'aide', tache: 'Bloqué' })).toEqual({ ok: true })
    expect(envois).toEqual([])
    expect(journal).toHaveBeenCalledWith('[relances] demande d’aide sans responsable de dossier')
    journal.mockRestore()
  })
  it('refuse un jeton inconnu, une réponse inconnue, ou un quota dépassé', async () => {
    expect((await repondreRelance(genererJeton(), { reponse: 'fait' })).ok).toBe(false)
    expect((await repondreRelance(JETON, { reponse: 'bof' })).ok).toBe(false)
    quota.ouvert = false
    expect((await repondreRelance(JETON, { reponse: 'fait' })).ok).toBe(false)
    expect(base.tables.formation_relance_destinataires[0].reponse).toBeNull()
  })
})

describe('seDesinscrire', () => {
  it('inscrit l’adresse une seule fois dans la liste des désinscrits', async () => {
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(base.tables.formation_desinscriptions.map((d) => d.email)).toEqual(['awa@x.ga'])
  })
  it('refuse un jeton inconnu', async () => {
    expect((await seDesinscrire(genererJeton())).ok).toBe(false)
  })
  it('reste possible avec un lien de plus de 60 jours ou un espace dépublié', async () => {
    base.tables.formation_relances[0].created_at = new Date(Date.now() - 200 * 86_400_000).toISOString()
    base.tables.formation_espaces[0].publie = false
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(base.tables.formation_desinscriptions.map((d) => d.email)).toEqual(['awa@x.ga'])
  })
})
