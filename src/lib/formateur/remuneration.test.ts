import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FausseBase } from './fausse-base.test-helper'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))

import {
  INDISPONIBLE,
  lireAPayerParFormateur,
  lireFicheFormateur,
  lireSessionsARemunerer,
  lireSessionsCloturees,
} from './remuneration'

const AWA = '11111111-1111-4111-8111-111111111111'
const PAUL = '22222222-2222-4222-8222-222222222222'
const S_AWA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const S_PAUL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const MIGRATION = expect.stringContaining('Appliquez la migration 20261219120000_formateur_remuneration_messages.sql')

let base = new FausseBase()
// La fausse base imite le client Supabase sur le sous-ensemble utilisé.
const admin = () => base.client() as unknown as Parameters<typeof lireSessionsCloturees>[0]
const FICHES = [
  { id: AWA, email: 'awa@exemple.test' },
  { id: PAUL, email: 'paul@exemple.test' },
]

beforeEach(() => {
  base = new FausseBase({
    collaborators: [
      { id: AWA, full_name: 'Awa Ndong', email: 'awa@exemple.test', whatsapp_phone: null, role: 'formateur', is_active: true, user_id: 'u-awa' },
    ],
    live_sessions_suivi: [
      { live_session_id: S_AWA, titre: 'IA pour les managers', date_formation: '2026-11-20', animateur: 'awa@exemple.test', supprimee_live_le: null },
      { live_session_id: S_PAUL, titre: 'Excel avancé', date_formation: '2026-11-22', animateur: null, supprimee_live_le: null },
    ],
    live_sessions_attributions: [{ live_session_id: S_PAUL, collaborator_id: PAUL }],
    formateur_remunerations: [
      { id: 'r1', collaborator_id: AWA, live_session_id: null, montant: 30_000, statut: 'a_payer' },
      { id: 'r2', collaborator_id: AWA, live_session_id: null, montant: 10_000, statut: 'a_payer' },
      { id: 'r3', collaborator_id: AWA, live_session_id: null, montant: 99_000, statut: 'paye' },
    ],
  })
})

describe('lireSessionsCloturees', () => {
  it('rattache chaque session à la fiche de son attribution', async () => {
    const r = await lireSessionsCloturees(admin())
    expect(r.erreur).toBeNull()
    expect(r.sessions.find((s) => s.id === S_PAUL)?.attribueA).toBe(PAUL)
  })
  it('attributions illisibles : indisponible, jamais une liste partielle', async () => {
    base.erreurs.live_sessions_attributions = { code: 'XX000' }
    expect(await lireSessionsCloturees(admin())).toEqual({ sessions: [], erreur: INDISPONIBLE })
  })
  it('table des attributions absente : les sessions restent lisibles, sans attribution', async () => {
    base.erreurs.live_sessions_attributions = { code: '42P01' }
    const r = await lireSessionsCloturees(admin())
    expect(r.erreur).toBeNull()
    expect(r.sessions).toHaveLength(2)
    expect(r.sessions.every((s) => s.attribueA === null)).toBe(true)
  })
  it('suivi illisible : indisponible ; suivi absent : aucune session et pas d’erreur', async () => {
    base.erreurs.live_sessions_suivi = { code: 'XX000' }
    expect(await lireSessionsCloturees(admin())).toEqual({ sessions: [], erreur: INDISPONIBLE })
    base.erreurs.live_sessions_suivi = { code: '42P01' }
    expect(await lireSessionsCloturees(admin())).toEqual({ sessions: [], erreur: null })
  })
})

describe('lireSessionsARemunerer', () => {
  it('propose les sessions animées par la fiche sans rémunération', async () => {
    const r = await lireSessionsARemunerer(admin(), PAUL, FICHES)
    expect(r).toEqual({ sessions: [expect.objectContaining({ id: S_PAUL })], erreur: null })
  })
  it('attributions illisibles : indisponible', async () => {
    base.erreurs.live_sessions_attributions = { code: 'XX000' }
    expect(await lireSessionsARemunerer(admin(), PAUL, FICHES)).toEqual({ sessions: [], erreur: INDISPONIBLE })
  })
  it('rémunérations illisibles : indisponible, ou migration si la table manque', async () => {
    base.erreurs.formateur_remunerations = { code: 'XX000' }
    expect(await lireSessionsARemunerer(admin(), PAUL, FICHES)).toEqual({ sessions: [], erreur: INDISPONIBLE })
    base.erreurs.formateur_remunerations = { code: 'PGRST205' }
    expect(await lireSessionsARemunerer(admin(), PAUL, FICHES)).toEqual({ sessions: [], erreur: MIGRATION })
  })
})

describe('lireAPayerParFormateur', () => {
  it('additionne les lignes à payer de chaque fiche', async () => {
    const r = await lireAPayerParFormateur(admin())
    expect(r.erreur).toBeNull()
    expect(r.montants.get(AWA)).toBe(40_000)
  })
  it('lecture impossible : aucun montant et une erreur, jamais un faux zéro', async () => {
    base.erreurs.formateur_remunerations = { code: 'XX000' }
    const r = await lireAPayerParFormateur(admin())
    expect(r.erreur).toBe(INDISPONIBLE)
    expect(r.montants.size).toBe(0)
    base.erreurs.formateur_remunerations = { code: '42P01' }
    expect((await lireAPayerParFormateur(admin())).erreur).toEqual(MIGRATION)
  })
})

describe('lireFicheFormateur', () => {
  it('renvoie la fiche au rôle formateur', async () => {
    expect(await lireFicheFormateur(admin(), AWA)).toEqual({ fiche: expect.objectContaining({ id: AWA, nom: 'Awa Ndong', actif: true }), erreur: null })
  })
  it('fiche absente : introuvable, sans erreur', async () => {
    expect(await lireFicheFormateur(admin(), PAUL)).toEqual({ fiche: null, erreur: null })
  })
  it('lecture impossible : indisponible, pas introuvable', async () => {
    base.erreurs.collaborators = { code: 'XX000' }
    expect(await lireFicheFormateur(admin(), AWA)).toEqual({ fiche: null, erreur: INDISPONIBLE })
  })
})
