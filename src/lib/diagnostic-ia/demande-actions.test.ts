import { beforeEach, describe, expect, it, vi } from 'vitest'

const USER = '11111111-1111-4111-8111-111111111111'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'

const etat = {
  user: null as { id: string } | null,
  debitOk: true,
  tables: {} as Record<string, Record<string, unknown>[]>,
  insertions: [] as { table: string; valeurs: Record<string, unknown> }[],
  /** Sur commande : erreur renvoyée par la lecture d'une table, ou par une insertion. */
  erreurLecture: {} as Record<string, { code: string }>,
  erreurInsertion: {} as Record<string, { code: string }>,
}
const whatsapp = vi.fn(async () => true)

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: etat.user } }) } }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { diagnosticDemandePerUser: { limit: 3, windowSeconds: 86_400 } },
  consumeRateLimit: async () => etat.debitOk,
}))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: (...a: unknown[]) => whatsapp(...(a as [])) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const filtres: Record<string, unknown> = {}
      let insertion: Record<string, unknown> | null = null
      const lignes = () =>
        (etat.tables[table] ?? []).filter((l) =>
          Object.entries(filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(l[c]) : l[c] === v)),
        )
      const requete = {
        select: () => requete,
        order: () => requete,
        limit: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        in: (c: string, v: unknown[]) => ((filtres[c] = v), requete),
        insert: (v: Record<string, unknown>) => {
          insertion = v
          etat.insertions.push({ table, valeurs: v })
          return requete
        },
        maybeSingle: async () => ({ data: lignes()[0] ?? null, error: null }),
        single: async () =>
          etat.erreurInsertion[table]
            ? { data: null, error: etat.erreurInsertion[table] }
            : { data: insertion ? { id: table === 'company_profiles' ? ENTREPRISE : 'diag-1' } : null, error: null },
        then: (ok: (r: { data: unknown; error: { code: string } | null }) => unknown) =>
          etat.erreurLecture[table] ? ok({ data: null, error: etat.erreurLecture[table] }) : ok({ data: lignes(), error: null }),
      }
      return requete
    },
  }),
}))

import { demanderDiagnostic } from './demande-actions'

const SAISIE = {
  // 'industrie' : un slug réel de SECTEURS_DIAGNOSTIC (l'action valide le secteur contre cette liste).
  nom: 'Brasserie du Nord', secteur: 'industrie', activite: 'Brasserie', ville: 'Libreville',
  departements: [{ label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}

beforeEach(() => {
  etat.user = { id: USER }
  etat.debitOk = true
  etat.tables = {}
  etat.insertions = []
  etat.erreurLecture = {}
  etat.erreurInsertion = {}
  whatsapp.mockClear()
  vi.stubEnv('STUDIA_TEAM_PHONE', '24100000000')
})

describe('demanderDiagnostic', () => {
  it('refuse un visiteur non connecté', async () => {
    etat.user = null
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Connectez-vous pour demander un diagnostic.' })
    expect(etat.insertions).toEqual([])
  })
  it('refuse une fiche invalide', async () => {
    expect((await demanderDiagnostic({ ...SAISIE, departements: [] })).ok).toBe(false)
    expect(etat.insertions).toEqual([])
  })
  it('refuse au-delà de la limite quotidienne', async () => {
    etat.debitOk = false
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Trop de demandes aujourd’hui. Réessayez demain.' })
  })
  it('refuse une seconde demande tant que la première est en cours', async () => {
    etat.tables.company_diagnostics = [{ id: 'x', demandeur_id: USER, statut: 'a_valider' }]
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Vous avez déjà une demande en cours.' })
  })
  it('n’enregistre rien quand la recherche d’une demande en cours échoue', async () => {
    etat.erreurLecture.company_diagnostics = { code: '57014' }
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Enregistrement impossible pour le moment. Réessayez.' })
    expect(etat.insertions).toEqual([])
  })
  it('traite le refus de l’index unique comme une demande déjà en cours', async () => {
    etat.erreurInsertion.company_diagnostics = { code: '23505' }
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Vous avez déjà une demande en cours.' })
    expect(whatsapp).not.toHaveBeenCalled()
  })
  it('renvoie l’échec générique pour une autre erreur d’insertion', async () => {
    etat.erreurInsertion.company_diagnostics = { code: '08006' }
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Enregistrement impossible pour le moment. Réessayez.' })
  })
  it('crée l’entreprise si besoin, enregistre la demande et prévient l’équipe', async () => {
    const r = await demanderDiagnostic(SAISIE)
    expect(r).toEqual({ ok: true })
    expect(etat.insertions.map((i) => i.table)).toEqual(['company_profiles', 'company_diagnostics'])
    expect(etat.insertions[0].valeurs).toMatchObject({ user_id: USER, nom_entreprise: 'Brasserie du Nord', contact_email: 'awa@exemple.ga' })
    expect(etat.insertions[1].valeurs).toMatchObject({ company_id: ENTREPRISE, demandeur_id: USER, statut: 'demande' })
    expect((etat.insertions[1].valeurs.fiche as { departements: { id: string }[] }).departements[0].id).toBe('maintenance')
    expect(whatsapp).toHaveBeenCalledTimes(1)
  })
  it('réutilise l’entreprise existante et autorise une demande après un refus', async () => {
    etat.tables.company_profiles = [{ id: ENTREPRISE, user_id: USER }]
    etat.tables.company_diagnostics = [{ id: 'x', demandeur_id: USER, statut: 'refuse' }]
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: true })
    expect(etat.insertions.map((i) => i.table)).toEqual(['company_diagnostics'])
  })
})
