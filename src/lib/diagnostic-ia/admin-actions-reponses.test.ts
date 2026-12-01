import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from './pack-generique'

/**
 * Actions admin du lot 3 : proposer des formations depuis un diagnostic, supprimer une réponse.
 * Fausse base en mémoire, par table, qui applique réellement les filtres : ce qui n'est pas
 * visé par une requête ne peut pas être modifié.
 */

const ADMIN = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const AUTRE_DIAGNOSTIC = '4a2d3c8b-7e6f-4a91-8b2c-3d4e5f607182'
const ENTREPRISE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const AUTRE_ENTREPRISE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const REPONSE = (n: number) => `0000000${n}-0000-4000-8000-000000000000`

const FICHE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE = packGenerique(FICHE.departements as never)

const TITRE_INITIATION = "Atelier d'initiation : regagner du temps sur vos tâches réelles"
const TITRE_REUNIONS = 'Réunions efficaces et comptes rendus'
const TITRE_ATELIER = 'Atelier métier Maintenance : vos tâches les plus lourdes'
const TITRE_REFERENTS = 'Programme référents : former vos relais internes'

type Ligne = Record<string, unknown>
interface Operation {
  table: string
  type: 'select' | 'insert' | 'update' | 'delete'
  valeurs?: unknown
  filtres: Record<string, unknown>
  /** Filtres « strictement supérieur à », tenus à part des égalités. */
  superieurs: Record<string, unknown>
}

const etat = { admin: true }
const base = {
  tables: {} as Record<string, Ligne[]>,
  operations: [] as Operation[],
  /** Sur commande : erreur rendue par une opération d'un type donné sur une table (`table:type`). */
  erreurs: {} as Record<string, { code: string }>,
  /** Sur commande : ce qu'un autre clic écrit juste avant la prochaine opération `table:type` (une seule fois). */
  avant: {} as Record<string, () => void>,
  prochainId: 1,
}

/**
 * Index uniques de la vraie base, rejoués ici : une insertion qui les viole est refusée en
 * bloc avec le code 23505, comme le fait Postgres.
 */
const CLES_UNIQUES: Record<string, (l: Ligne) => string> = {
  company_proposals: (l) => `${l.company_id}|${String(l.titre).trim().toLowerCase()}`,
}
const revalidations = vi.fn()

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: ADMIN, role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: (chemin: string) => revalidations(chemin) }))
vi.mock('@/lib/security/rate-limit', () => ({ plafondGenerationDiagnostic: () => ({ limit: 20, windowSeconds: 86_400 }), consumeRateLimit: async () => true }))
vi.mock('./generation', () => ({ genererCatalogue: vi.fn() }))
vi.mock('@/lib/email/send', () => ({ sendEmail: async () => true, isEmailConfigured: () => true }))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: async () => true }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const op: Operation = { table, type: 'select', filtres: {}, superieurs: {} }
      base.operations.push(op)
      let plage: [number, number] | null = null
      const visees = () =>
        (base.tables[table] ?? []).filter(
          (l) =>
            Object.entries(op.filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(l[c]) : l[c] === v)) &&
            Object.entries(op.superieurs).every(([c, v]) => String(l[c]) > String(v)),
        )
      const executer = (): { data: Ligne[] | null; error: { code: string } | null } => {
        const cle = `${table}:${op.type}`
        const concurrent = base.avant[cle]
        if (concurrent) {
          delete base.avant[cle]
          concurrent()
        }
        const erreur = base.erreurs[cle]
        if (erreur) return { data: null, error: erreur }
        if (op.type === 'insert') {
          const nouvelles = (op.valeurs as Ligne[]).map((v) => ({ id: `nouvelle-${base.prochainId++}`, statut: 'proposee', ...v }))
          const unique = CLES_UNIQUES[table]
          if (unique) {
            const prises = new Set((base.tables[table] ?? []).map(unique))
            for (const n of nouvelles) {
              if (prises.has(unique(n))) return { data: null, error: { code: '23505' } }
              prises.add(unique(n))
            }
          }
          base.tables[table] = [...(base.tables[table] ?? []), ...nouvelles]
          return { data: nouvelles, error: null }
        }
        const lignes = visees()
        if (op.type === 'update') for (const l of lignes) Object.assign(l, op.valeurs)
        if (op.type === 'delete') base.tables[table] = (base.tables[table] ?? []).filter((l) => !lignes.includes(l))
        return { data: plage ? lignes.slice(plage[0], plage[1] + 1) : lignes, error: null }
      }
      const requete = {
        select: () => requete,
        order: () => requete,
        limit: () => requete,
        eq: (c: string, v: unknown) => ((op.filtres[c] = v), requete),
        in: (c: string, v: unknown[]) => ((op.filtres[c] = v), requete),
        gt: (c: string, v: unknown) => ((op.superieurs[c] = v), requete),
        insert: (v: unknown) => ((op.type = 'insert'), (op.valeurs = Array.isArray(v) ? v : [v]), requete),
        update: (v: unknown) => ((op.type = 'update'), (op.valeurs = v), requete),
        delete: () => ((op.type = 'delete'), requete),
        range: async (debut: number, fin: number) => ((plage = [debut, fin]), executer()),
        maybeSingle: async () => {
          const r = executer()
          return { data: r.data?.[0] ?? null, error: r.error }
        },
        then: (suite: (r: { data: Ligne[] | null; error: { code: string } | null }) => unknown) => suite(executer()),
      }
      return requete
    },
  }),
}))

import { proposerFormationsDiagnostic, supprimerReponse } from './admin-actions'

/** Une réponse cohérente du département Maintenance, qui cite l'intérêt « reunions ». */
const reponse = (n: number, valeurs: Ligne = {}): Ligne => ({
  id: REPONSE(n), diagnostic_id: ID, cid: `cid-${n}`, departement_id: 'maint', departement_libre: null,
  contenu: {
    v: 1, cid: `cid-${n}`, dept: 'maint', deptLibre: '', famille: null, fonction: `Technicien ${n}`, level: 1,
    tasks: [{ id: 'emails', label: 'E-mails', freq: 'jour', dur: 'd22', source: [], pain: [], format: null, audience: [], wish: [], ideal: '', custom: false, hours: 84, potential: 50 }],
    interests: ['reunions'], formatPref: [], brakes: [], question: '', totalHours: 84,
  },
  total_heures: 84, incoherente: false, envois: 1, recue_le: `2026-12-0${n}T08:00:00.000Z`, ...valeurs,
})

const proposition = (id: string, titre: string, valeurs: Ligne = {}): Ligne => ({
  id, company_id: ENTREPRISE, type: 'sur_mesure', catalogue_ref: null, titre, justification: 'Ancienne justification.',
  score: 10, origine: 'diagnostic', statut: 'proposee', ...valeurs,
})

const propositions = () => base.tables.company_proposals
const ecritures = () => base.operations.filter((o) => o.type !== 'select')

const CREE_LE = '2026-11-10T09:00:00.000Z'
const PLUS_TOT = '2026-10-01T09:00:00.000Z'
const PLUS_TARD = '2026-11-20T09:00:00.000Z'
const autreDiagnostic = (valeurs: Ligne = {}): Ligne => ({
  id: AUTRE_DIAGNOSTIC, company_id: ENTREPRISE, statut: 'publie', fiche: FICHE, config: CATALOGUE, created_at: PLUS_TARD, ...valeurs,
})
const PLUS_RECENT = { ok: false, error: 'Un diagnostic plus récent existe pour cette entreprise : proposez les formations depuis celui-ci.' }
const EN_PARTIE = { ok: false, error: 'Les propositions n’ont été enregistrées qu’en partie. Relancez l’action.' }
/** Ce que le code a journalisé, à plat. */
const journal = () => vi.mocked(console.error).mock.calls.map((appel) => appel.join(' ')).join('\n')

beforeEach(() => {
  etat.admin = true
  base.operations = []
  base.erreurs = {}
  base.avant = {}
  base.prochainId = 1
  base.tables = {
    company_diagnostics: [{ id: ID, company_id: ENTREPRISE, statut: 'publie', fiche: FICHE, config: CATALOGUE, created_at: CREE_LE }],
    company_diagnostic_responses: [reponse(1), reponse(2), reponse(3)],
    company_proposals: [],
  }
  revalidations.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('proposerFormationsDiagnostic', () => {
  it('refuse un compte non admin avant tout accès à la base', async () => {
    etat.admin = false
    await expect(proposerFormationsDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    expect(base.operations).toEqual([])
  })

  it('refuse un identifiant invalide et une demande introuvable', async () => {
    expect(await proposerFormationsDiagnostic('x')).toEqual({ ok: false, error: 'Demande introuvable.' })
    expect(base.operations).toEqual([])
    base.tables.company_diagnostics = []
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Demande introuvable.' })
    expect(ecritures()).toEqual([])
  })

  it('exige un questionnaire publié ou clos', async () => {
    for (const statut of ['demande', 'generation', 'a_valider', 'refuse']) {
      base.tables.company_diagnostics[0].statut = statut
      expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Publiez le questionnaire avant de proposer des formations.' })
    }
    expect(ecritures()).toEqual([])
    base.tables.company_diagnostics[0].statut = 'clos'
    expect((await proposerFormationsDiagnostic(ID)).ok).toBe(true)
  })

  it('s’arrête si les réponses sont illisibles', async () => {
    base.erreurs['company_diagnostic_responses:select'] = { code: 'XX000' }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Les réponses sont illisibles pour le moment.' })
    expect(ecritures()).toEqual([])
  })

  it('s’arrête si le catalogue enregistré est illisible', async () => {
    base.tables.company_diagnostics[0].config = { taches: [] }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Le catalogue de cette demande est illisible.' })
    expect(ecritures()).toEqual([])
  })

  it('exige 3 réponses cohérentes', async () => {
    base.tables.company_diagnostic_responses = [reponse(1), reponse(2), reponse(3, { incoherente: true })]
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Il faut au moins 3 réponses cohérentes.' })
    expect(ecritures()).toEqual([])
  })

  it('ne lit que les réponses de ce diagnostic', async () => {
    base.tables.company_diagnostic_responses = [reponse(1), reponse(2), reponse(3, { diagnostic_id: AUTRE_DIAGNOSTIC })]
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Il faut au moins 3 réponses cohérentes.' })
  })

  it('insère les propositions nouvelles, sur mesure et d’origine « diagnostic »', async () => {
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 3, mises_a_jour: 0, retirees: 0 })
    expect(propositions().map((p) => p.titre)).toEqual([TITRE_INITIATION, TITRE_REUNIONS, TITRE_ATELIER])
    for (const p of propositions()) {
      expect(p).toMatchObject({ company_id: ENTREPRISE, type: 'sur_mesure', catalogue_ref: null, origine: 'diagnostic', cree_par: ADMIN })
      expect(p.justification).toEqual(expect.any(String))
    }
    expect(propositions().map((p) => p.score)).toEqual([100, 99, 60])
  })

  it('met à jour une proposition « proposée » issue du diagnostic, sans la dupliquer', async () => {
    base.tables.company_proposals = [proposition('p-reunions', TITRE_REUNIONS)]
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 2, mises_a_jour: 1, retirees: 0 })
    expect(propositions().filter((p) => p.titre === TITRE_REUNIONS)).toHaveLength(1)
    expect(propositions()[0]).toMatchObject({
      id: 'p-reunions', score: 99, justification: '100 % des répondants citent « Des réunions plus courtes et mieux suivies ».', statut: 'proposee',
    })
  })

  it('ne touche ni une proposition retenue, ni une écartée, ni une proposition d’une autre origine', async () => {
    const decidees = [
      proposition('p-retenue', TITRE_INITIATION, { statut: 'retenue' }),
      proposition('p-ecartee', TITRE_REUNIONS, { statut: 'ecartee' }),
      // Même titre à la casse et aux accents près : c'est la même proposition.
      proposition('p-manuelle', TITRE_ATELIER.toUpperCase(), { origine: 'manuelle' }),
      proposition('p-analyse', 'Sur mesure : gestes en entrepôt', { origine: 'analyse' }),
    ]
    base.tables.company_proposals = decidees.map((p) => ({ ...p }))
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 0, mises_a_jour: 0, retirees: 0 })
    expect(propositions()).toEqual(decidees)
    expect(ecritures()).toEqual([])
  })

  it('retire une proposition « proposée » du diagnostic que le calcul ne reprend plus, et elle seule', async () => {
    const gardees = [
      proposition('p-retenue', TITRE_REFERENTS + ' (retenue)', { statut: 'retenue' }),
      proposition('p-ecartee', 'Clinique écartée', { statut: 'ecartee' }),
      proposition('p-manuelle', 'Ajoutée à la main', { origine: 'manuelle' }),
      proposition('p-analyse', 'Suggestion de l’analyse', { origine: 'analyse' }),
      proposition('p-ailleurs', TITRE_REFERENTS, { company_id: AUTRE_ENTREPRISE }),
    ]
    base.tables.company_proposals = [proposition('p-perimee', TITRE_REFERENTS), ...gardees.map((p) => ({ ...p }))]
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 3, mises_a_jour: 0, retirees: 1 })
    expect(propositions().map((p) => p.id)).not.toContain('p-perimee')
    expect(propositions().slice(0, gardees.length)).toEqual(gardees)
    const retrait = ecritures().find((o) => o.type === 'delete')
    expect(retrait?.filtres).toEqual({ company_id: ENTREPRISE, origine: 'diagnostic', statut: 'proposee', id: ['p-perimee'] })
  })

  it('n’écrit jamais dans les propositions d’une autre entreprise', async () => {
    const ailleurs = proposition('p-ailleurs', TITRE_REUNIONS, { company_id: AUTRE_ENTREPRISE })
    base.tables.company_proposals = [{ ...ailleurs }]
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 3, mises_a_jour: 0, retirees: 0 })
    expect(propositions()[0]).toEqual(ailleurs)
  })

  it('demande la migration quand la base refuse l’origine « diagnostic »', async () => {
    base.erreurs['company_proposals:insert'] = { code: '23514' }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({
      ok: false, error: 'Appliquez la migration 20261218120000_company_diagnostics.sql pour activer les propositions issues du diagnostic.',
    })
    expect(propositions()).toEqual([])
  })

  it('signale une lecture ou une écriture impossible des propositions', async () => {
    base.erreurs['company_proposals:select'] = { code: 'XX000' }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Lecture ou enregistrement impossible. Réessayez dans un instant.' })
    base.erreurs = { 'company_proposals:insert': { code: 'XX000' } }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Lecture ou enregistrement impossible. Réessayez dans un instant.' })
  })

  it('refuse quand un diagnostic plus récent, publié ou clos, existe pour la même entreprise', async () => {
    for (const statut of ['publie', 'clos']) {
      base.tables.company_diagnostics = [base.tables.company_diagnostics[0], autreDiagnostic({ statut })]
      expect(await proposerFormationsDiagnostic(ID)).toEqual(PLUS_RECENT)
    }
    expect(ecritures()).toEqual([])
    expect(propositions()).toEqual([])
    // Depuis le plus récent des deux, l'action passe.
    base.tables.company_diagnostic_responses = [1, 2, 3].map((n) => reponse(n, { diagnostic_id: AUTRE_DIAGNOSTIC }))
    expect((await proposerFormationsDiagnostic(AUTRE_DIAGNOSTIC)).ok).toBe(true)
  })

  it('ne se laisse pas bloquer par un diagnostic plus ancien, non publié, de même date ou d’une autre entreprise', async () => {
    const sansEffet = [
      autreDiagnostic({ created_at: PLUS_TOT }),
      autreDiagnostic({ created_at: CREE_LE }),
      autreDiagnostic({ company_id: AUTRE_ENTREPRISE }),
      ...['demande', 'generation', 'a_valider', 'refuse'].map((statut) => autreDiagnostic({ statut })),
    ]
    for (const autre of sansEffet) {
      base.tables.company_diagnostics = [base.tables.company_diagnostics[0], autre]
      base.tables.company_proposals = []
      expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 3, mises_a_jour: 0, retirees: 0 })
    }
  })

  it('n’écrit rien si la recherche d’un diagnostic plus récent échoue', async () => {
    // La première lecture (la demande elle-même) passe ; la seconde, celle des diagnostics plus récents, échoue.
    base.avant['company_diagnostics:select'] = () => {
      base.avant['company_diagnostics:select'] = () => {
        base.erreurs['company_diagnostics:select'] = { code: 'XX000' }
      }
    }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Vérification impossible pour le moment. Réessayez.' })
    expect(ecritures()).toEqual([])
  })

  it('refuse un calcul sur des réponses tronquées', async () => {
    base.tables.company_diagnostic_responses = Array.from({ length: 5001 }, (_, n) => reponse(1, { id: `r-${n}` }))
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Trop de réponses pour un calcul fiable : contactez l’équipe technique.' })
    expect(ecritures()).toEqual([])
  })

  it('double clic : une proposition insérée entre-temps par l’autre clic est tenue pour déjà présente', async () => {
    // L'autre clic insère tout juste avant : l'index unique refuse le lot (23505), sans que ce soit un échec.
    base.avant['company_proposals:insert'] = () => {
      base.tables.company_proposals.push(
        proposition('c-1', TITRE_INITIATION), proposition('c-2', TITRE_REUNIONS), proposition('c-3', TITRE_ATELIER),
      )
    }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 0, mises_a_jour: 0, retirees: 0 })
    expect(propositions().map((p) => p.id)).toEqual(['c-1', 'c-2', 'c-3'])
  })

  it('double clic : seules les propositions qui manquent encore sont insérées, sans doublon', async () => {
    base.avant['company_proposals:insert'] = () => {
      base.tables.company_proposals.push(proposition('c-2', TITRE_REUNIONS))
    }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 2, mises_a_jour: 0, retirees: 0 })
    expect(propositions().map((p) => p.titre).sort()).toEqual([TITRE_INITIATION, TITRE_REUNIONS, TITRE_ATELIER].sort())
    expect(journal()).toBe('')
  })

  it('reste un échec quand l’insertion une à une bute sur autre chose qu’un doublon', async () => {
    base.avant['company_proposals:insert'] = () => {
      base.tables.company_proposals.push(proposition('c-2', TITRE_REUNIONS))
      // Le lot est refusé pour doublon ; la reprise ligne à ligne tombe ensuite sur une panne.
      base.avant['company_proposals:insert'] = () => {
        base.erreurs['company_proposals:insert'] = { code: 'XX000' }
      }
    }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: false, error: 'Lecture ou enregistrement impossible. Réessayez dans un instant.' })
  })

  it('signale une mise à jour en échec au lieu de l’avaler, et la journalise sans donnée', async () => {
    base.tables.company_proposals = [proposition('p-reunions', TITRE_REUNIONS)]
    base.erreurs['company_proposals:update'] = { code: 'XX000' }
    expect(await proposerFormationsDiagnostic(ID)).toEqual(EN_PARTIE)
    // Le reste a bien été écrit : c'est un enregistrement partiel, à relancer.
    expect(propositions().map((p) => p.titre)).toEqual([TITRE_REUNIONS, TITRE_INITIATION, TITRE_ATELIER])
    expect(propositions()[0]).toMatchObject({ justification: 'Ancienne justification.', score: 10 })
    expect(journal()).toContain('XX000')
    expect(journal()).not.toMatch(/réunions|répondants|Brasserie/i)
    expect(revalidations.mock.calls.map((c) => c[0])).toContain(`/admin/entreprise/${ENTREPRISE}`)
  })

  it('signale un retrait en échec au lieu de l’avaler, et le journalise sans donnée', async () => {
    base.tables.company_proposals = [proposition('p-perimee', TITRE_REFERENTS)]
    base.erreurs['company_proposals:delete'] = { code: 'XX000' }
    expect(await proposerFormationsDiagnostic(ID)).toEqual(EN_PARTIE)
    expect(propositions().map((p) => p.id)).toContain('p-perimee')
    expect(propositions()).toHaveLength(4)
    expect(journal()).toContain('XX000')
    expect(journal()).not.toMatch(/référents|répondants|Brasserie/i)
  })

  it('ne tient pas pour un échec une proposition décidée entre la lecture et l’écriture', async () => {
    base.tables.company_proposals = [proposition('p-reunions', TITRE_REUNIONS), proposition('p-perimee', TITRE_REFERENTS)]
    base.avant['company_proposals:update'] = () => {
      for (const p of propositions()) p.statut = 'retenue'
    }
    expect(await proposerFormationsDiagnostic(ID)).toEqual({ ok: true, ajoutees: 2, mises_a_jour: 0, retirees: 0 })
    expect(propositions().slice(0, 2)).toMatchObject([
      { id: 'p-reunions', statut: 'retenue', justification: 'Ancienne justification.' }, { id: 'p-perimee', statut: 'retenue' },
    ])
  })

  it('rafraîchit la fiche du diagnostic et le dossier de l’entreprise', async () => {
    await proposerFormationsDiagnostic(ID)
    const chemins = revalidations.mock.calls.map((c) => c[0])
    expect(chemins).toContain(`/admin/entreprise/diagnostics/${ID}`)
    expect(chemins).toContain(`/admin/entreprise/${ENTREPRISE}`)
  })
})

describe('supprimerReponse', () => {
  it('refuse un compte non admin avant tout accès à la base', async () => {
    etat.admin = false
    await expect(supprimerReponse(ID, REPONSE(1))).rejects.toThrow('REDIRECTION')
    expect(base.operations).toEqual([])
    expect(base.tables.company_diagnostic_responses).toHaveLength(3)
  })

  it('supprime la réponse visée, et elle seule', async () => {
    expect(await supprimerReponse(ID, REPONSE(2))).toEqual({ ok: true })
    expect(base.tables.company_diagnostic_responses.map((r) => r.id)).toEqual([REPONSE(1), REPONSE(3)])
    expect(ecritures()).toHaveLength(1)
    expect(ecritures()[0]).toMatchObject({ table: 'company_diagnostic_responses', type: 'delete', filtres: { id: REPONSE(2), diagnostic_id: ID } })
    expect(revalidations.mock.calls.map((c) => c[0])).toContain(`/admin/entreprise/diagnostics/${ID}`)
  })

  it('ne supprime pas une réponse d’un autre diagnostic', async () => {
    base.tables.company_diagnostic_responses = [reponse(1), reponse(4, { diagnostic_id: AUTRE_DIAGNOSTIC })]
    expect(await supprimerReponse(ID, REPONSE(4))).toEqual({ ok: false, error: 'Réponse introuvable.' })
    expect(base.tables.company_diagnostic_responses).toHaveLength(2)
    expect(revalidations).not.toHaveBeenCalled()
  })

  it('refuse des identifiants invalides sans toucher à la base', async () => {
    expect(await supprimerReponse('x', REPONSE(1))).toEqual({ ok: false, error: 'Réponse introuvable.' })
    expect(await supprimerReponse(ID, 'x')).toEqual({ ok: false, error: 'Réponse introuvable.' })
    expect(await supprimerReponse(ID, undefined as never)).toEqual({ ok: false, error: 'Réponse introuvable.' })
    expect(base.operations).toEqual([])
  })

  it('signale une suppression impossible', async () => {
    base.erreurs['company_diagnostic_responses:delete'] = { code: 'XX000' }
    expect(await supprimerReponse(ID, REPONSE(1))).toEqual({ ok: false, error: 'Suppression impossible. Réessayez.' })
    expect(base.tables.company_diagnostic_responses).toHaveLength(3)
  })
})
