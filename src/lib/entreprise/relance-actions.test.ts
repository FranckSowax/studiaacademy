import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ADMIN = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const SAISIE = { objet: 'Vos ressources', message: 'Bonjour, voici vos ressources de formation.' }

const etat = { user: null as { id: string } | null, role: null as string | null }
const envois: { to: string; text: string; headers?: Record<string, string> }[] = []
const email = { configure: true, lot: 'ok' as 'ok' | 'refuse' | 'incertain' }
const lots: { taille: number; idempotencyKey?: string }[] = []

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: etat.user } }) },
    rpc: async () => ({ data: etat.role, error: null }),
  }),
}))
vi.mock('next/navigation', () => ({
  redirect: (vers: string) => {
    throw new Error(`REDIRECTION:${vers}`)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))
vi.mock('@/lib/email/send', () => ({
  isEmailConfigured: () => email.configure,
  sendEmailBatch: async (messages: { to: string; text: string; headers?: Record<string, string> }[], options?: { idempotencyKey?: string }) => {
    lots.push({ taille: messages.length, idempotencyKey: options?.idempotencyKey })
    if (email.lot === 'refuse') return { ok: false, incertain: false }
    if (email.lot === 'incertain') return { ok: false, incertain: true }
    envois.push(...messages)
    return { ok: true, acceptes: messages.length }
  },
}))

const { envoyerRelance } = await import('./relance-actions')

const participants = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, prenom: `P${i}`, email: `p${i}@x.ga`, academy_user_id: null as string | null }))

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  envois.length = 0
  lots.length = 0
  email.configure = true
  email.lot = 'ok'
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: LIVE }],
    live_sessions_suivi: [{ live_session_id: LIVE, titre: 'Atelier IA', date_formation: '2026-11-20', donnees: { participants: participants(3) } }],
    profiles: [],
    collaborators: [],
    formation_desinscriptions: [],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_empreinte: null }],
    formation_relances: [],
    formation_relance_destinataires: [],
  })
  etat.user = { id: ADMIN }
  etat.role = 'admin'
})
afterEach(() => vi.restoreAllMocks())

describe('envoyerRelance', () => {
  it('est refusé à un compte sans rôle d’équipe, avant toute lecture', async () => {
    etat.role = null
    await expect(envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).rejects.toThrow('REDIRECTION:/dashboard')
    expect(base.clients).toBe(0)
  })
  it('exige la confirmation', async () => {
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, false)).toEqual({ ok: false, error: 'Confirmez la relance avant l’envoi.' })
    expect(envois).toEqual([])
  })
  it('refuse si l’e-mail n’est pas configuré ou si l’espace n’est pas publié', async () => {
    email.configure = false
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
    email.configure = true
    base.tables.formation_espaces[0].publie = false
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
    expect(envois).toEqual([])
  })
  it('envoie un lien personnel à chacun, en un seul lot, et ne conserve que les empreintes', async () => {
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toEqual({ ok: true, envoyes: 3, refuses: 0 })
    expect(envois.map((m) => m.to)).toEqual(['p0@x.ga', 'p1@x.ga', 'p2@x.ga'])
    // Un seul appel, avec l'identifiant de la relance pour clé d'idempotence.
    expect(lots).toEqual([{ taille: 3, idempotencyKey: base.tables.formation_relances[0].id }])
    const lignes = base.tables.formation_relance_destinataires
    expect(lignes.map((l) => l.envoye)).toEqual([true, true, true])
    const jeton = envois[0].text.match(/\/ressources\/([A-Za-z0-9_-]{43})/)?.[1]
    expect(jeton).toBeTruthy()
    expect(JSON.stringify(base.tables)).not.toContain(jeton as string)
    expect(base.tables.formation_relances[0]).toMatchObject({ espace_id: ESPACE, objet: 'Vos ressources', par: ADMIN })
    // Chaque e-mail porte son en-tête de désinscription en un clic.
    for (const m of envois) expect(m.headers?.['List-Unsubscribe']).toMatch(/^<.+>$/)
  })
  it('refuse plus de 100 destinataires', async () => {
    base.tables.live_sessions_suivi[0].donnees = { participants: participants(101) }
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
    expect(envois).toEqual([])
  })
  it('numérote les envois (rang 1 puis 2)', async () => {
    await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    base.tables.formation_relances[0].created_at = new Date(Date.now() - 8 * 86_400_000).toISOString()
    base.tables.formation_relance_destinataires.forEach((l) => (l.reponse = null))
    base.tables.live_sessions_suivi[0].donnees = { participants: participants(4) }
    await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    expect(base.tables.formation_relances.map((r) => r.rang)).toEqual([1, 2])
  })
  it('refuse proprement un envoi concurrent (23505), sans aucun e-mail', async () => {
    base.erreurs.formation_relances = { insert: { code: '23505' } }
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toEqual({
      ok: false, error: 'Une relance vient d’être envoyée pour cette formation. Rechargez la page.',
    })
    expect(envois).toEqual([])
    expect(base.tables.formation_relance_destinataires).toEqual([])
  })
  it.each(['formation_desinscriptions', 'formation_relances', 'collaborators', 'profiles', 'live_sessions_suivi'])(
    'n’envoie rien si la lecture de %s échoue',
    async (table) => {
      base.erreurs[table] = { select: { code: 'XX000' } }
      expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toEqual({
        ok: false, error: 'Lecture impossible, aucun e-mail envoyé. Réessayez dans un instant.',
      })
      expect(envois).toEqual([])
      expect(base.tables.formation_relances).toEqual([])
    },
  )
  it('écarte l’équipe sans tenir compte de la casse, et par compte Academy', async () => {
    const liste = participants(3)
    liste[2].academy_user_id = 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0'
    base.tables.live_sessions_suivi[0].donnees = { participants: liste }
    base.tables.collaborators = [{ user_id: null, email: 'P0@X.GA' }]
    base.tables.profiles = [{ id: 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', email: 'autre@studia.ga', role: 'admin' }]
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toMatchObject({ ok: true, envoyes: 1 })
    expect(envois.map((m) => m.to)).toEqual(['p1@x.ga'])
  })
  it('un lot refusé ne consomme pas d’envoi : la relance est supprimée', async () => {
    email.lot = 'refuse'
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toEqual({
      ok: false, error: 'Aucun e-mail n’a été accepté par le service d’envoi. Rien n’est compté : réessayez dans un instant.',
    })
    expect(base.tables.formation_relances).toEqual([])
    email.lot = 'ok'
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toMatchObject({ ok: true, envoyes: 3 })
    expect(base.tables.formation_relances.map((r) => r.rang)).toEqual([1])
  })
  it('un lot au résultat incertain reste compté, pour ne jamais écrire deux fois', async () => {
    email.lot = 'incertain'
    const r = await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    expect(r.ok).toBe(false)
    expect(base.tables.formation_relances).toHaveLength(1)
    expect(base.tables.formation_relance_destinataires.map((l) => l.envoye)).toEqual([false, false, false])
  })
  it('refuse un second envoi le même jour, et tout envoi sans destinataire', async () => {
    await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    const second = await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    expect(second).toEqual({ ok: false, error: 'Attendez 7 jours entre deux relances.' })
    base.tables.formation_relances = []
    base.tables.live_sessions_suivi[0].donnees = { participants: [] }
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
  })
})
