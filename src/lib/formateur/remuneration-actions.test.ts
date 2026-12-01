import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FausseBase } from './fausse-base.test-helper'

const AWA = '11111111-1111-4111-8111-111111111111'
const PAUL = '22222222-2222-4222-8222-222222222222'
const S_AWA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const S_PAUL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const L_A_PAYER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const L_PAYEE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const L_ANNULEE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'

const etat = { admin: true, base: new FausseBase() }

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => etat.base.client() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))

import {
  ajouterLigneLibre,
  annulerPaiement,
  annulerRemuneration,
  enregistrerRemunerationSession,
  marquerPaye,
} from './remuneration-actions'
import { INDISPONIBLE } from './remuneration'

const ligne = (id: string, statut: string, over: Record<string, unknown> = {}) => ({
  id,
  collaborator_id: AWA,
  live_session_id: null,
  libelle: 'Atelier IA',
  date_prestation: '2026-11-10',
  montant: 30_000,
  statut,
  paye_le: statut === 'paye' ? '2026-11-20' : null,
  reference_paiement: statut === 'paye' ? 'VIR-1' : null,
  ...over,
})

const remunerations = () => etat.base.lignes('formateur_remunerations')
const notifications = () => etat.base.lignes('notifications')

beforeEach(() => {
  etat.admin = true
  etat.base = new FausseBase({
    collaborators: [
      { id: AWA, full_name: 'Awa Ndong', email: 'awa@exemple.test', whatsapp_phone: null, role: 'formateur', is_active: true, user_id: 'u-awa' },
      // Fiche sans compte : ni compte lié, ni profil de même adresse.
      { id: PAUL, full_name: 'Paul Obame', email: 'paul@exemple.test', whatsapp_phone: null, role: 'formateur', is_active: true, user_id: null },
    ],
    profiles: [],
    live_sessions_suivi: [
      { live_session_id: S_AWA, titre: 'IA pour les managers', date_formation: '2026-11-20', animateur: 'AWA@exemple.test', supprimee_live_le: null },
      // Animateur inconnu : la session revient à la fiche de l'attribution.
      { live_session_id: S_PAUL, titre: 'Excel avancé', date_formation: '2026-11-22', animateur: null, supprimee_live_le: null },
    ],
    live_sessions_attributions: [{ live_session_id: S_PAUL, collaborator_id: PAUL }],
    formateur_remunerations: [ligne(L_A_PAYER, 'a_payer'), ligne(L_PAYEE, 'paye'), ligne(L_ANNULEE, 'annule')],
    notifications: [],
  })
})

describe('refus d’un compte non admin', () => {
  it('chaque action est refusée avant tout accès à la base', async () => {
    etat.admin = false
    const appels = [
      () => enregistrerRemunerationSession(AWA, S_AWA, 25_000),
      () => ajouterLigneLibre(AWA, { libelle: 'Prime', date: '2026-11-30', montant: 1 }),
      () => marquerPaye(L_A_PAYER, { date: '', reference: '' }),
      () => annulerPaiement(L_PAYEE),
      () => annulerRemuneration(L_A_PAYER),
    ]
    for (const appel of appels) await expect(appel()).rejects.toThrow('REDIRECTION')
    expect(etat.base.acces).toBe(0)
  })
})

describe('rémunération d’une session', () => {
  it('copie le titre et la date de la session et prévient le formateur', async () => {
    expect(await enregistrerRemunerationSession(AWA, S_AWA, '25 000')).toEqual({ ok: true })
    expect(remunerations().at(-1)).toMatchObject({
      collaborator_id: AWA,
      live_session_id: S_AWA,
      libelle: 'IA pour les managers',
      date_prestation: '2026-11-20',
      montant: 25_000,
      cree_par: 'admin-1',
    })
    expect(notifications()).toEqual([
      expect.objectContaining({ user_id: 'u-awa', title: 'Nouvelle rémunération : 25 000 FCFA', link: '/professeur/remuneration' }),
    ])
  })
  it('refuse un montant invalide avant tout accès à la base', async () => {
    expect((await enregistrerRemunerationSession(AWA, S_AWA, '0')).ok).toBe(false)
    expect(etat.base.acces).toBe(0)
  })
  it('refuse une seconde ligne active pour la même session ; une ligne annulée ne bloque pas', async () => {
    remunerations().push(ligne('ffffffff-ffff-4fff-8fff-ffffffffffff', 'annule', { live_session_id: S_AWA }))
    expect(await enregistrerRemunerationSession(AWA, S_AWA, 25_000)).toEqual({ ok: true })
    expect(await enregistrerRemunerationSession(AWA, S_AWA, 25_000)).toEqual({ ok: false, error: 'Cette session a déjà une rémunération.' })
  })
  it('traduit l’erreur d’unicité de la base (deux enregistrements simultanés)', async () => {
    etat.base.erreursInsertion.formateur_remunerations = { code: '23505' }
    expect(await enregistrerRemunerationSession(AWA, S_AWA, 25_000)).toEqual({ ok: false, error: 'Cette session a déjà une rémunération.' })
    expect(notifications()).toHaveLength(0)
  })
  it('refuse une session animée par un autre formateur', async () => {
    expect(await enregistrerRemunerationSession(PAUL, S_AWA, 25_000)).toEqual({
      ok: false,
      error: 'Cette session n’a pas été animée par ce formateur.',
    })
  })
  it('à défaut d’animateur connu, paie la fiche de l’attribution ; sans compte, aucune notification et pas d’erreur', async () => {
    expect(await enregistrerRemunerationSession(PAUL, S_PAUL, 40_000)).toEqual({ ok: true })
    expect(notifications()).toHaveLength(0)
  })
  it('un échec de notification n’empêche pas l’enregistrement', async () => {
    etat.base.erreurs.notifications = { code: 'XX000' }
    expect(await enregistrerRemunerationSession(AWA, S_AWA, 25_000)).toEqual({ ok: true })
    expect(remunerations().some((l) => l.live_session_id === S_AWA)).toBe(true)
  })
  it('fiches illisibles : refus « indisponible » au lieu de décider sur l’attribution seule, rien n’est écrit', async () => {
    // Session animée par Awa (d'après Studia Live) mais attribuée à Paul.
    etat.base.lignes('live_sessions_attributions').push({ live_session_id: S_AWA, collaborator_id: PAUL })
    // Seule la liste des fiches (reconnue à son tri) échoue ; la fiche de Paul reste lisible.
    etat.base.avantRequete = ({ table, appels }) => (table === 'collaborators' && appels.includes('order') ? { code: 'XX000' } : undefined)
    const avant = remunerations().length
    expect(await enregistrerRemunerationSession(PAUL, S_AWA, 25_000)).toEqual({ ok: false, error: INDISPONIBLE })
    expect(remunerations()).toHaveLength(avant)
    expect(notifications()).toHaveLength(0)
  })
  it('suivi ou attribution illisibles : refus « indisponible », rien n’est écrit', async () => {
    const avant = remunerations().length
    etat.base.erreurs.live_sessions_suivi = { code: 'XX000' }
    expect(await enregistrerRemunerationSession(PAUL, S_PAUL, 25_000)).toEqual({ ok: false, error: INDISPONIBLE })
    etat.base.erreurs.live_sessions_suivi = undefined
    etat.base.erreurs.live_sessions_attributions = { code: 'XX000' }
    expect(await enregistrerRemunerationSession(PAUL, S_PAUL, 25_000)).toEqual({ ok: false, error: INDISPONIBLE })
    expect(remunerations()).toHaveLength(avant)
  })
  it('fiche illisible : refus « indisponible », pas « introuvable »', async () => {
    etat.base.erreurs.collaborators = { code: 'XX000' }
    expect(await enregistrerRemunerationSession(AWA, S_AWA, 25_000)).toEqual({ ok: false, error: INDISPONIBLE })
    expect(await ajouterLigneLibre(AWA, { libelle: 'Prime', date: '2026-11-02', montant: 1 })).toEqual({ ok: false, error: INDISPONIBLE })
  })
  it('table absente : demande d’appliquer la migration', async () => {
    etat.base.erreurs.formateur_remunerations = { code: '42P01' }
    const r = await enregistrerRemunerationSession(AWA, S_AWA, 25_000)
    expect(r).toEqual({ ok: false, error: expect.stringContaining('Appliquez la migration 20261219120000_formateur_remuneration_messages.sql') })
  })
})

describe('ligne libre', () => {
  it('enregistre et prévient le formateur', async () => {
    expect(await ajouterLigneLibre(AWA, { libelle: ' Présentiel Owendo ', date: '2026-11-02', montant: '40 000' })).toEqual({ ok: true })
    expect(remunerations().at(-1)).toMatchObject({ libelle: 'Présentiel Owendo', live_session_id: null, montant: 40_000 })
    expect(notifications()[0]).toMatchObject({ title: 'Nouvelle rémunération : 40 000 FCFA' })
  })
  it('refuse une saisie invalide et une fiche inconnue', async () => {
    expect((await ajouterLigneLibre(AWA, { libelle: '', date: '2026-11-02', montant: 1 })).ok).toBe(false)
    expect(await ajouterLigneLibre('33333333-3333-4333-8333-333333333333', { libelle: 'Prime', date: '2026-11-02', montant: 1 })).toEqual({
      ok: false,
      error: 'Formateur introuvable.',
    })
  })
})

describe('statuts', () => {
  const statut = (id: string) => remunerations().find((l) => l.id === id)
  it('marquer payé : date du jour par défaut, référence, notification', async () => {
    expect(await marquerPaye(L_A_PAYER, { date: '', reference: ' VIR-9 ' })).toEqual({ ok: true })
    expect(statut(L_A_PAYER)).toMatchObject({ statut: 'paye', reference_paiement: 'VIR-9' })
    expect(statut(L_A_PAYER)?.paye_le).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(notifications()[0]).toMatchObject({ title: 'Paiement effectué : 30 000 FCFA', link: '/professeur/remuneration' })
  })
  it('annuler le paiement : la ligne repasse à payer, sans date ni référence', async () => {
    expect(await annulerPaiement(L_PAYEE)).toEqual({ ok: true })
    expect(statut(L_PAYEE)).toMatchObject({ statut: 'a_payer', paye_le: null, reference_paiement: null })
  })
  it('annuler une ligne à payer ou payée', async () => {
    expect(await annulerRemuneration(L_A_PAYER)).toEqual({ ok: true })
    expect(await annulerRemuneration(L_PAYEE)).toEqual({ ok: true })
    expect(statut(L_PAYEE)?.statut).toBe('annule')
  })
  it('refuse les transitions interdites', async () => {
    const refus = { ok: false, error: 'Cette ligne ne peut pas changer de cette façon.' }
    expect(await marquerPaye(L_PAYEE, { date: '', reference: '' })).toEqual(refus)
    expect(await annulerPaiement(L_A_PAYER)).toEqual(refus)
    expect(await annulerRemuneration(L_ANNULEE)).toEqual(refus)
    expect(await marquerPaye(L_ANNULEE, { date: '', reference: '' })).toEqual(refus)
    expect(statut(L_ANNULEE)?.statut).toBe('annule')
  })
  it('refuse une date de paiement invalide sans rien écrire', async () => {
    expect((await marquerPaye(L_A_PAYER, { date: '2026-02-30', reference: '' })).ok).toBe(false)
    expect(statut(L_A_PAYER)?.statut).toBe('a_payer')
  })
  it('refuse une date de paiement dans le futur sans rien écrire', async () => {
    expect(await marquerPaye(L_A_PAYER, { date: '2999-01-01', reference: '' })).toEqual({
      ok: false,
      error: 'La date de paiement ne peut pas être dans le futur.',
    })
    expect(statut(L_A_PAYER)?.statut).toBe('a_payer')
  })
  it('une ligne modifiée entre la lecture et l’écriture n’est pas écrasée', async () => {
    // Un autre admin paie la ligne juste après notre lecture.
    etat.base.avantRequete = ({ table, operation }) => {
      if (table === 'formateur_remunerations' && operation === 'update') Object.assign(statut(L_A_PAYER) ?? {}, { statut: 'paye', reference_paiement: 'VIR-AUTRE' })
      return undefined
    }
    expect(await marquerPaye(L_A_PAYER, { date: '', reference: 'VIR-MOI' })).toEqual({
      ok: false,
      error: 'Cette ligne a changé entre-temps. Rechargez la page.',
    })
    expect(statut(L_A_PAYER)).toMatchObject({ statut: 'paye', reference_paiement: 'VIR-AUTRE' })
    expect(notifications()).toHaveLength(0)
  })
  it('un échec de notification n’empêche pas le paiement', async () => {
    etat.base.erreurs.notifications = { code: 'XX000' }
    expect(await marquerPaye(L_A_PAYER, { date: '2026-11-30', reference: '' })).toEqual({ ok: true })
    expect(statut(L_A_PAYER)?.statut).toBe('paye')
  })
})
