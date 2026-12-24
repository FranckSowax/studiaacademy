import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FausseBase } from './fausse-base.test-helper'

const DEPOT = '11111111-1111-4111-8111-111111111111'
const FORMATION = '22222222-2222-4222-8222-222222222222'
const FORMATEUR = '33333333-3333-4333-8333-333333333333'
const DATE = '44444444-4444-4444-8444-444444444444'
const JETON = 'j'.repeat(32)
const PROPOSE_LE = '2026-12-20T10:00:00.000Z'
const CLE = 'cle-de-test-suffisamment-longue-0123456789'

const etat = { admin: true, base: new FausseBase() }
const envois: string[] = []

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => etat.base.client() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/formations/generation-creation', () => ({ creerGeneration: vi.fn() }))
vi.mock('@/lib/inbox/site-request', () => ({ acknowledgeSiteRequest: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({
  consumeRateLimit: async () => ({ allowed: true, ok: true }),
  currentClientIp: async () => '127.0.0.1',
  RATE_LIMITS: { depotFormateurPerIp: {}, depotFormateurPerJeton: {} },
}))
vi.mock('@/lib/whatsapp', async (original) => ({
  ...(await original<typeof import('@/lib/whatsapp')>()),
  sendWhatsApp: async (_numero: string, texte: string) => {
    envois.push(texte)
    return true
  },
}))

import { POST } from '@/app/api/agent/formateurs/[id]/route'
import { demanderChangement, demanderCorrections, preparerDocuments, validerVersion } from './depots-actions'
import { enregistrerPartDue, enregistrerSignature, envoyerEnRelecture, mettreEnVente, planifierEntretien, proposerAccord } from './depots-admin-actions'

const ACCORD = { prix: '25 000', partEnLigne: '50', partPresentiel: '40', locauxMode: 'inclus', locauxTarif: '', precisions: '' }

const depot = () => etat.base.lignes('formateur_depots')[0]
function preparer(valeurs: Record<string, unknown>, tables: Record<string, Record<string, unknown>[]> = {}) {
  etat.base = new FausseBase({
    formateur_depots: [
      {
        id: DEPOT, jeton: JETON, statut: 'etude', nom: 'Awa Test', telephone: '24174000001', titre: 'Excel', modalites: ['en_ligne', 'presentiel'],
        prix_vente_fcfa: null, part_en_ligne_pct: null, part_presentiel_pct: null, locaux_mode: null, accord_propose_le: null, accord_accepte_le: null,
        retour_formateur: null, collaborator_id: null, formation_id: null, generation_id: null, ...valeurs,
      },
    ],
    ...tables,
  })
}
const VENDU = {
  statut: 'en_ligne', prix_vente_fcfa: 25000, part_en_ligne_pct: 50, part_presentiel_pct: 40, locaux_mode: 'inclus',
  accord_propose_le: PROPOSE_LE, accord_accepte_le: PROPOSE_LE, collaborator_id: FORMATEUR, formation_id: FORMATION,
}
const VENTES = {
  formation_enrollments: [
    { id: 'e1', formation_id: FORMATION, status: 'active', payment_amount_fcfa: 25000 },
    { id: 'e2', formation_id: FORMATION, status: 'revoked', payment_amount_fcfa: 25000 },
    { id: 'e3', formation_id: FORMATION, status: 'active', payment_amount_fcfa: null },
  ],
  presentiel_sessions: [{ id: DATE, formation_id: FORMATION }],
  presentiel_reservations: [
    { id: 'r1', session_id: DATE, status: 'confirmed', payment_amount_fcfa: 100000 },
    { id: 'r2', session_id: DATE, status: 'pending', payment_amount_fcfa: 100000 },
  ],
}

beforeEach(() => {
  etat.admin = true
  envois.length = 0
  vi.stubEnv('AGENT_PROSPECTION_KEY', CLE)
})

describe('accord', () => {
  it('va de l’entretien à la signature, et n’ouvre les supports qu’après', async () => {
    preparer({ statut: 'recu' })
    expect((await proposerAccord(DEPOT, ACCORD)).ok).toBe(false)
    expect((await planifierEntretien(DEPOT, '2020-01-01T10:00')).ok).toBe(false)
    expect((await planifierEntretien(DEPOT, '2099-01-12T10:00')).ok).toBe(true)
    expect(depot()).toMatchObject({ statut: 'entretien', entretien_le: '2099-01-12T09:00:00.000Z' })
    expect(envois[0]).toContain('Haut de Gué-Gué')
    expect((await proposerAccord(DEPOT, ACCORD)).ok).toBe(true)
    expect(depot()).toMatchObject({ statut: 'accord_propose', prix_vente_fcfa: 25000, part_en_ligne_pct: 50, part_presentiel_pct: 40 })
    expect(envois[1]).toContain(`/formateurs/suivi/${JETON}`)
    expect(await preparerDocuments(JETON, [{ nom: 'cours.pdf', taille: 10 }])).toMatchObject({ ok: false, error: expect.stringMatching(/après la signature/) })
    expect((await enregistrerSignature(DEPOT, '2099-01-12')).ok).toBe(false)
    expect((await enregistrerSignature(DEPOT, '2026-12-20')).ok).toBe(true)
    expect(depot()).toMatchObject({ statut: 'accord_accepte', accord_accepte_le: '2026-12-20T11:00:00.000Z' })
  })
  it('renvoie à l’équipe un changement demandé avant la signature, pas après', async () => {
    preparer({ statut: 'entretien' })
    expect((await demanderChangement(JETON, 'Plutôt jeudi')).ok).toBe(true)
    expect(depot()).toMatchObject({ statut: 'etude', retour_formateur: 'Plutôt jeudi' })
    preparer({ ...VENDU, statut: 'preparation' })
    expect((await demanderChangement(JETON, 'Autre prix')).ok).toBe(false)
  })
  it('fige la part d’un lieu où il y a eu des ventes, pas l’autre', async () => {
    preparer({ ...VENDU, statut: 'preparation' }, { ...VENTES, presentiel_reservations: [] })
    expect(await proposerAccord(DEPOT, { ...ACCORD, partEnLigne: '60' })).toMatchObject({ ok: false, error: expect.stringMatching(/en ligne/) })
    expect((await proposerAccord(DEPOT, { ...ACCORD, partPresentiel: '45' })).ok).toBe(true)
  })
  it('exige un admin', async () => {
    preparer({})
    etat.admin = false
    await expect(proposerAccord(DEPOT, ACCORD)).rejects.toThrow()
    expect(etat.base.acces).toBe(0)
  })
})

describe('relecture', () => {
  const FICHE = { formations: [{ id: FORMATION, titre: 'Excel', slug: 'x', is_published: false, live_code: null }], formation_lessons: [{ id: 'l1', formation_id: FORMATION }] }
  it('ne met en vente qu’après les corrections et la validation du formateur', async () => {
    preparer({ ...VENDU, statut: 'preparation' }, FICHE)
    expect((await mettreEnVente(DEPOT)).ok).toBe(false)
    expect((await validerVersion(JETON)).ok).toBe(false)
    expect((await envoyerEnRelecture(DEPOT, '')).ok).toBe(true)
    expect((await demanderCorrections(JETON, 'Leçon 2 : un chiffre faux')).ok).toBe(true)
    expect(depot()).toMatchObject({ statut: 'preparation', retour_formateur: 'Leçon 2 : un chiffre faux' })
    expect((await envoyerEnRelecture(DEPOT, '')).ok).toBe(true)
    expect((await validerVersion(JETON)).ok).toBe(true)
    expect(depot()).toMatchObject({ statut: 'valide', validation_le: expect.any(String), retour_formateur: null })
    expect((await mettreEnVente(DEPOT)).ok).toBe(true)
    expect(etat.base.lignes('formations')[0].is_published).toBe(true)
  })
  it('refuse un lien qui n’est pas une adresse web', async () => {
    preparer({ ...VENDU, statut: 'preparation' }, FICHE)
    expect((await envoyerEnRelecture(DEPOT, 'javascript:alert(1)')).ok).toBe(false)
  })
})

describe('ventes', () => {
  it('applique la part de chaque lieu et n’enregistre pas deux fois', async () => {
    preparer(VENDU, { ...VENTES, collaborators: [{ id: FORMATEUR, full_name: 'Awa', role: 'formateur', is_active: true }] })
    expect((await enregistrerPartDue(DEPOT)).ok).toBe(true)
    // 25 000 × 50 % + 100 000 × 40 %
    expect(etat.base.lignes('formateur_remunerations')).toMatchObject([{ montant: 52500, depot_cumul: 52500, depot_id: DEPOT }])
    expect(await enregistrerPartDue(DEPOT)).toMatchObject({ ok: false, error: expect.stringMatching(/Aucune part/) })
  })
  it('ne met pas en vente un dossier dont l’accord n’est pas accepté', async () => {
    preparer({ ...VENDU, statut: 'accord_propose', accord_accepte_le: null }, { formations: [{ id: FORMATION, slug: 'x', is_published: false, live_code: 'ABC' }] })
    expect((await mettreEnVente(DEPOT)).ok).toBe(false)
    expect(etat.base.lignes('formations')[0].is_published).toBe(false)
  })
})

describe('API de l’agent', () => {
  const appel = async (corps: unknown, cle = CLE) => {
    const reponse = await POST(new Request('https://exemple.test', { method: 'POST', headers: { authorization: `Bearer ${cle}` }, body: JSON.stringify(corps) }), {
      params: Promise.resolve({ id: DEPOT }),
    })
    if (!reponse) throw new Error('Aucune réponse')
    return reponse
  }
  it('prend en étude un dossier reçu et range la fiche d’étude, sans écrire au formateur', async () => {
    preparer({ statut: 'recu' })
    expect((await appel({ statut: 'etude', note: 'Vu', etude: { avis: 'Solide' } })).status).toBe(200)
    expect(depot()).toMatchObject({ statut: 'etude', etude: { avis: 'Solide', points_a_completer: [] } })
    expect(envois).toEqual([])
  })
  it('refuse une mauvaise clé, une mise en vente et la réouverture d’un refus', async () => {
    preparer({ statut: 'refuse' })
    expect((await appel({ note: 'x' }, 'fausse')).status).toBe(401)
    expect((await appel({ statut: 'en_ligne' })).status).toBe(400)
    expect((await appel({ statut: 'etude', note: 'x' })).status).toBe(409)
    expect(depot().statut).toBe('refuse')
    expect(etat.base.lignes('formateur_depot_evenements')).toEqual([])
  })
})
