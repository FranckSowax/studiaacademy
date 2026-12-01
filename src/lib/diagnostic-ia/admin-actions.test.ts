import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from './pack-generique'

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const FICHE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE = packGenerique(FICHE.departements as never)

const etat = {
  admin: true,
  debitOk: true,
  ligne: null as Record<string, unknown> | null,
  majs: [] as Record<string, unknown>[],
}
const generer = vi.fn()

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({
  plafondGenerationDiagnostic: () => ({ limit: 20, windowSeconds: 86_400 }),
  consumeRateLimit: async () => etat.debitOk,
}))
vi.mock('./generation', () => ({ genererCatalogue: (...a: unknown[]) => generer(...a) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from() {
      let maj: Record<string, unknown> | null = null
      const filtres: Record<string, unknown> = {}
      const correspond = () =>
        etat.ligne !== null &&
        Object.entries(filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(etat.ligne![c]) : etat.ligne![c] === v))
      const requete = {
        select: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        in: (c: string, v: unknown[]) => ((filtres[c] = v), requete),
        update: (v: Record<string, unknown>) => ((maj = v), requete),
        maybeSingle: async () => ({ data: correspond() ? etat.ligne : null, error: null }),
        then: (ok: (r: { data: unknown; error: null }) => unknown) => {
          if (maj && correspond()) {
            etat.majs.push(maj)
            etat.ligne = { ...etat.ligne!, ...maj }
            return ok({ data: [{ id: ID }], error: null })
          }
          return ok({ data: [], error: null })
        },
      }
      return requete
    },
  }),
}))

import { enregistrerCatalogue, genererDiagnostic, refuserDiagnostic, utiliserPackGenerique } from './admin-actions'

beforeEach(() => {
  etat.admin = true
  etat.debitOk = true
  etat.ligne = { id: ID, statut: 'demande', fiche: FICHE, config: null, updated_at: new Date().toISOString() }
  etat.majs = []
  generer.mockReset()
})

describe('genererDiagnostic', () => {
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(genererDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    expect(generer).not.toHaveBeenCalled()
  })
  it('refuse un identifiant invalide et une demande introuvable', async () => {
    expect(await genererDiagnostic('x')).toEqual({ ok: false, error: 'Demande introuvable.' })
    etat.ligne = null
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Demande introuvable.' })
  })
  it('refuse quand le plafond du jour est atteint, sans appeler le modèle', async () => {
    etat.debitOk = false
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Plafond de générations atteint pour aujourd’hui.' })
    expect(generer).not.toHaveBeenCalled()
  })
  it('refuse une demande publiée, close ou refusée', async () => {
    for (const statut of ['publie', 'clos', 'refuse']) {
      etat.ligne = { ...etat.ligne!, statut }
      expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Cette demande ne peut plus être générée.' })
    }
  })
  it('ne lance pas deux générations en même temps', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation' }
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Une génération est déjà en cours.' })
  })
  it('reprend une génération restée bloquée plus de cinq minutes', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation', updated_at: new Date(Date.now() - 6 * 60_000).toISOString() }
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: [], trace: { modele: 'm', jetonsEntree: 1, jetonsSortie: 2, cout: 0.01 } })
    expect((await genererDiagnostic(ID)).ok).toBe(true)
  })
  it('enregistre le catalogue, ses défauts et la trace', async () => {
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: ['un défaut'], trace: { modele: 'm', jetonsEntree: 900, jetonsSortie: 1200, cout: 0.004 } })
    expect(await genererDiagnostic(ID)).toEqual({ ok: true, defauts: ['un défaut'] })
    expect(etat.majs[0]).toMatchObject({ statut: 'generation' })
    expect(etat.majs[1]).toMatchObject({
      statut: 'a_valider', config: CATALOGUE, defauts: ['un défaut'], origine_config: 'modele',
      modele: 'm', jetons_entree: 900, jetons_sortie: 1200, cout: 0.004, erreur: null,
    })
  })
  it('revient à « demande » avec le message quand le modèle échoue', async () => {
    generer.mockResolvedValue({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect(etat.majs[1]).toMatchObject({ statut: 'demande', erreur: 'Le modèle est indisponible pour le moment.' })
  })
})

describe('utiliserPackGenerique', () => {
  it('pose le pack sans appeler le modèle', async () => {
    expect(await utiliserPackGenerique(ID)).toEqual({ ok: true, defauts: [] })
    expect(generer).not.toHaveBeenCalled()
    expect(etat.majs[0]).toMatchObject({ statut: 'a_valider', origine_config: 'pack', defauts: [] })
  })
})

describe('enregistrerCatalogue', () => {
  it('enregistre une correction et recalcule les défauts', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    const corrige = { ...CATALOGUE, taches: CATALOGUE.taches.slice(0, 5) }
    const r = await enregistrerCatalogue(ID, corrige)
    expect(r.ok && r.defauts).toEqual(['« Maintenance » a 5 tâches visibles : il en faut entre 6 et 12.'])
  })
  it('refuse une forme invalide et une demande qui n’est pas en relecture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    expect(await enregistrerCatalogue(ID, { taches: [] })).toEqual({ ok: false, error: 'Catalogue invalide.' })
    etat.ligne = { ...etat.ligne!, statut: 'demande' }
    expect(await enregistrerCatalogue(ID, CATALOGUE)).toEqual({ ok: false, error: 'Cette demande n’est pas en relecture.' })
  })
})

describe('refuserDiagnostic', () => {
  it('exige un motif et enregistre le refus', async () => {
    expect(await refuserDiagnostic(ID, '  ')).toEqual({ ok: false, error: 'Indiquez le motif du refus.' })
    expect(await refuserDiagnostic(ID, 'Demande en double')).toEqual({ ok: true })
    expect(etat.majs[0]).toMatchObject({ statut: 'refuse', motif_refus: 'Demande en double' })
  })
})
