import { beforeEach, describe, expect, it, vi } from 'vitest'

const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const SAISIE = {
  nom: 'Brasserie du Nord', secteur: 'industrie', activite: 'Brasserie', ville: 'Libreville',
  departements: [{ label: 'Comptabilité', famille: 'finance', effectif: 8 }],
  suite: 'm365', licence_ia: 'aucune', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}

const etat = {
  admin: true,
  insertions: [] as { table: string; valeurs: Record<string, unknown> }[],
  erreurInsertion: {} as Record<string, { code: string }>,
}

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const requete = {
        insert: (v: Record<string, unknown>) => (etat.insertions.push({ table, valeurs: v }), requete),
        select: () => requete,
        single: async () =>
          etat.erreurInsertion[table]
            ? { data: null, error: etat.erreurInsertion[table] }
            : { data: { id: table === 'company_profiles' ? ENTREPRISE : 'diag-1' }, error: null },
      }
      return requete
    },
  }),
}))

import { creerDiagnosticProspection } from './prospection-actions'

beforeEach(() => {
  etat.admin = true
  etat.insertions = []
  etat.erreurInsertion = {}
})

describe('creerDiagnosticProspection', () => {
  it('refuse un compte non admin avant toute écriture', async () => {
    etat.admin = false
    await expect(creerDiagnosticProspection(SAISIE)).rejects.toThrow('REDIRECTION')
    expect(etat.insertions).toEqual([])
  })
  it('refuse une fiche incomplète sans rien écrire', async () => {
    expect(await creerDiagnosticProspection({ ...SAISIE, departements: [] })).toEqual({ ok: false, error: 'Vérifiez les champs du formulaire.' })
    expect(etat.insertions).toEqual([])
  })
  it('crée l’entreprise prospect puis une demande sans demandeur, pour que rien ne parte automatiquement', async () => {
    expect(await creerDiagnosticProspection(SAISIE)).toEqual({ ok: true, id: 'diag-1' })
    const [entreprise, diagnostic] = etat.insertions
    expect(entreprise.table).toBe('company_profiles')
    expect(entreprise.valeurs).toMatchObject({ nom_entreprise: 'Brasserie du Nord', contact_email: 'awa@exemple.ga', cree_par_admin: 'admin-1' })
    expect(entreprise.valeurs).not.toHaveProperty('user_id')
    expect(diagnostic.table).toBe('company_diagnostics')
    expect(diagnostic.valeurs).toMatchObject({ company_id: ENTREPRISE, demandeur_id: null, statut: 'demande' })
  })
  it('s’arrête si l’entreprise ne peut pas être créée', async () => {
    etat.erreurInsertion.company_profiles = { code: 'XX000' }
    expect(await creerDiagnosticProspection(SAISIE)).toMatchObject({ ok: false })
    expect(etat.insertions.map((i) => i.table)).toEqual(['company_profiles'])
  })
})
