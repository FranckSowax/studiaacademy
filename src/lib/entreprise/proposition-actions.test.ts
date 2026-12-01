import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Refus par rôle, enregistrement de l'analyse et décisions sur les
 * formations proposées. Faux client Supabase et faux WhatsApp : aucun réseau.
 */

const ADMIN = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const P_DATA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const P_SECU = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const P_MESURE = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
const FORMATION = '99999999-9999-4999-8999-999999999999'
const ANCIENNE = '77777777-7777-4777-8777-777777777777'

const etat = { user: null as { id: string } | null, role: null as string | null }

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

const whatsapp = vi.fn()
vi.mock('@/lib/whatsapp', () => ({
  sendWhatsApp: async (telephone: string, message: string) => {
    whatsapp(telephone, message)
    return true
  },
}))

interface Operation {
  table: string
  type: 'select' | 'insert' | 'update' | 'delete'
  valeurs?: unknown
  filtres: Record<string, unknown>
}
const base = {
  tables: {} as Record<string, Record<string, unknown>[]>,
  erreurInsertion: null as { code: string } | null,
  operations: [] as Operation[],
}
const clientsService = vi.fn()

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    clientsService()
    return {
      from(table: string) {
        const op: Operation = { table, type: 'select', filtres: {} }
        base.operations.push(op)
        const lignes = () =>
          (base.tables[table] ?? []).filter((l) =>
            Object.entries(op.filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(l[c]) : l[c] === v)),
          )
        const resultat = () =>
          op.type === 'insert' && base.erreurInsertion ? { data: null, error: base.erreurInsertion } : { data: lignes(), error: null }
        const requete = {
          select: () => requete,
          order: () => requete,
          limit: () => requete,
          is: () => requete,
          eq(colonne: string, valeur: unknown) {
            op.filtres[colonne] = valeur
            return requete
          },
          in(colonne: string, valeurs: unknown[]) {
            op.filtres[colonne] = valeurs
            return requete
          },
          insert(valeurs: unknown) {
            op.type = 'insert'
            op.valeurs = valeurs
            return requete
          },
          update(valeurs: unknown) {
            op.type = 'update'
            op.valeurs = valeurs
            return requete
          },
          delete() {
            op.type = 'delete'
            return requete
          },
          maybeSingle: async () => {
            const r = resultat()
            return { data: r.data?.[0] ?? null, error: r.error }
          },
          then: (suite: (r: { data: unknown; error: unknown }) => unknown) => suite(resultat()),
        }
        return requete
      },
    }
  },
}))

const actions = await import('./proposition-actions')

const ENTREES: [string, () => Promise<unknown>][] = [
  ['lancerAnalyse', () => actions.lancerAnalyse(ENTREPRISE)],
  ['deciderProposition', () => actions.deciderProposition(ENTREPRISE, P_DATA, 'retenue')],
  ['ajouterProposition', () => actions.ajouterProposition(ENTREPRISE, { catalogue_ref: 'F1' })],
  ['lierFormation', () => actions.lierFormation(ENTREPRISE, P_MESURE, FORMATION)],
]

const ecritures = () => base.operations.filter((o) => o.type !== 'select')

beforeEach(() => {
  vi.stubEnv('STUDIA_TEAM_PHONE', '24100000000')
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://www.studia.academy/')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  clientsService.mockReset()
  whatsapp.mockReset()
  base.operations = []
  base.erreurInsertion = null
  base.tables = {
    company_profiles: [{ id: ENTREPRISE, nom_entreprise: 'Sobraga' }],
    company_sessions: [{ id: 'l', company_id: ENTREPRISE, live_session_id: LIVE, presentiel_session_id: null }],
    live_sessions_suivi: [
      {
        live_session_id: LIVE, code: 'NXUPU9', titre: 'Atelier IA',
        donnees: {
          participants: [{ prenom: 'Awa', email: 'awa@exemple.ga' }],
          indicateurs: {
            themes: [
              { titre: 'Lire un tableau de bord', taux: 30 },
              { titre: 'Mots de passe', taux: 50 },
              { titre: 'Gestes en entrepôt', taux: 40 },
            ],
            recommandations: [],
          },
        },
      },
    ],
    company_proposals: [
      // Suggestion d'une ancienne analyse, sans décision : une nouvelle analyse peut la retirer.
      { id: P_DATA, company_id: ENTREPRISE, type: 'catalogue', catalogue_ref: 'F4', titre: 'Data', statut: 'proposee', origine: 'analyse', formation_id: null },
      // Écartée par l'admin : conservée.
      { id: P_SECU, company_id: ENTREPRISE, type: 'catalogue', catalogue_ref: 'F5', titre: 'Cybersécurité', statut: 'ecartee', origine: 'analyse', formation_id: null },
      // Ajoutée à la main : conservée.
      { id: P_MESURE, company_id: ENTREPRISE, type: 'sur_mesure', catalogue_ref: null, titre: 'Copilot logistique', statut: 'proposee', origine: 'manuelle', formation_id: null },
    ],
    formations: [
      { id: FORMATION, titre: 'Copilot pour la logistique', live_code: 'copilot', is_published: true },
      { id: ANCIENNE, titre: 'Ancienne formation', live_code: null, is_published: true },
    ],
  }
  etat.user = { id: ADMIN }
  etat.role = 'admin'
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('refus par rôle', () => {
  const PROFILS: [string, { id: string } | null, string | null, string][] = [
    ['personne non connectée', null, null, '/equipe/connexion'],
    ['client sans rôle d’équipe', { id: ADMIN }, null, '/dashboard'],
    ['agent messagerie', { id: ADMIN }, 'agent', '/dashboard'],
  ]
  for (const [profil, user, role, destination] of PROFILS) {
    it.each(ENTREES)(`${profil} : %s est refusé avant toute lecture`, async (_nom, appeler) => {
      etat.user = user
      etat.role = role
      await expect(appeler()).rejects.toThrow(`REDIRECTION:${destination}`)
      expect(clientsService).not.toHaveBeenCalled()
      expect(whatsapp).not.toHaveBeenCalled()
    })
  }
})

describe('lancerAnalyse', () => {
  it('en repli par règles : seulement du sur-mesure, et les anciennes suggestions sans décision sont retirées', async () => {
    const r = await actions.lancerAnalyse(ENTREPRISE)
    // Sans clé OpenRouter : repli sur l'analyse par règles, qui ne propose plus l'ancien catalogue F1…F8.
    expect(r).toEqual({ ok: true, sessions: 1, ajoutees: 1, mises_a_jour: 0, retirees: 1, origine: 'regles', modele: null })
    expect(base.operations.find((o) => o.table === 'company_analyses')?.valeurs).toMatchObject({ origine: 'regles', modele: null, sessions: 1 })

    // Nouvelle : le thème hors catalogue devient du sur-mesure.
    const insertion = base.operations.find((o) => o.table === 'company_proposals' && o.type === 'insert')
    expect(insertion?.valeurs).toEqual([
      expect.objectContaining({
        company_id: ENTREPRISE, type: 'sur_mesure', catalogue_ref: null, titre: 'Sur mesure : Gestes en entrepôt',
        origine: 'analyse', cree_par: ADMIN,
      }),
    ])
    // Seule la suggestion F4 de l'ancienne analyse, restée sans décision, est retirée :
    // ni la proposition écartée (F5), ni celle ajoutée à la main.
    const retraits = base.operations.filter((o) => o.table === 'company_proposals' && o.type === 'delete')
    expect(retraits).toHaveLength(1)
    expect(retraits[0].filtres).toEqual({ company_id: ENTREPRISE, origine: 'analyse', statut: 'proposee', id: [P_DATA] })
    expect(base.operations.filter((o) => o.type === 'update')).toEqual([])
  })

  it('ne retire jamais une proposition issue du diagnostic IA, même restée sans décision', async () => {
    const P_DIAGNOSTIC = '55555555-5555-4555-8555-555555555555'
    base.tables.company_proposals.push({
      id: P_DIAGNOSTIC, company_id: ENTREPRISE, type: 'sur_mesure', catalogue_ref: null, titre: 'Réunions efficaces et comptes rendus',
      statut: 'proposee', origine: 'diagnostic', formation_id: null,
    })
    expect(await actions.lancerAnalyse(ENTREPRISE)).toMatchObject({ ok: true, retirees: 1 })
    const retraits = base.operations.filter((o) => o.table === 'company_proposals' && o.type === 'delete')
    expect(retraits).toHaveLength(1)
    // Le retrait est borné deux fois : par la liste des identifiants et par l'origine « analyse ».
    expect(retraits[0].filtres).toEqual({ company_id: ENTREPRISE, origine: 'analyse', statut: 'proposee', id: [P_DATA] })
    expect(base.operations.filter((o) => o.type === 'update')).toEqual([])
  })

  it('avec OpenRouter : analyse par IA, propositions détaillées et synthèse conservée, sans identité envoyée', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'cle-de-test')
    base.tables.company_profiles[0] = { ...base.tables.company_profiles[0], secteur: 'Agroalimentaire', effectif_estime: '250', ville: 'Libreville' }
    base.tables.formations = [{ id: FORMATION, titre: 'Copilot pour la logistique', is_published: true, niveau: 'Initiation', live_code: 'copilot' }]
    const reponse = {
      synthese: 'Les équipes ont participé ; la lecture des tableaux de bord reste à travailler.',
      points_forts: ['Bonne participation.'],
      axes_de_progres: ['Tableaux de bord à 30 %.'],
      formations: [
        { type: 'en_ligne', ref: 'A1', titre: 'x', pourquoi: 'Le groupe gagne du temps avec Copilot.', objectifs: ['Préparer un bon de livraison'], format: null, public: 'Logistique', priorite: 1 },
        { type: 'sur_mesure', ref: null, titre: 'Tableaux de bord de production', pourquoi: 'Thème à 30 %.', objectifs: ['Lire un indicateur'], format: 'atelier_metier', public: 'Chefs d’équipe', priorite: 2 },
      ],
    }
    const fauxFetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reponse) } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fauxFetch)

    const r = await actions.lancerAnalyse(ENTREPRISE)
    expect(r).toMatchObject({ ok: true, origine: 'ia', modele: 'z-ai/glm-5.3-flash', ajoutees: 2 })

    const envoye = String((fauxFetch.mock.calls[0] as unknown as [string, { body: string }])[1].body)
    expect(envoye).toContain('Agroalimentaire')
    expect(envoye).not.toMatch(/Awa|awa@|Sobraga/)

    expect(base.operations.find((o) => o.table === 'company_proposals' && o.type === 'insert')?.valeurs).toEqual([
      expect.objectContaining({
        type: 'catalogue', catalogue_ref: `formation:${FORMATION}`, formation_id: FORMATION, titre: 'Copilot pour la logistique',
        details: { objectifs: ['Préparer un bon de livraison'], format: null, public: 'Logistique' },
      }),
      expect.objectContaining({
        type: 'sur_mesure', titre: 'Sur mesure : Tableaux de bord de production',
        details: { objectifs: ['Lire un indicateur'], format: 'atelier_metier', public: 'Chefs d’équipe' },
      }),
    ])
    expect(base.operations.find((o) => o.table === 'company_analyses')?.valeurs).toMatchObject({
      origine: 'ia', modele: 'z-ai/glm-5.3-flash',
      contenu: { synthese: reponse.synthese, points_forts: ['Bonne participation.'], axes_de_progres: ['Tableaux de bord à 30 %.'] },
    })
    vi.unstubAllGlobals()
  })

  it('modèle en panne : repli sur les règles, signalé dans le résultat', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'cle-de-test')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
    expect(await actions.lancerAnalyse(ENTREPRISE)).toMatchObject({ ok: true, origine: 'regles', modele: null })
    vi.unstubAllGlobals()
  })

  it('n’écrit aucune donnée nominative dans les propositions', async () => {
    await actions.lancerAnalyse(ENTREPRISE)
    expect(JSON.stringify(ecritures())).not.toMatch(/Awa|awa@/)
  })

  it('sans session lisible : rien à analyser, rien d’écrit', async () => {
    base.tables.company_sessions = []
    const r = await actions.lancerAnalyse(ENTREPRISE)
    expect(r.ok).toBe(false)
    expect(ecritures()).toEqual([])
  })
})

describe('deciderProposition', () => {
  it('retenir une formation sur mesure prévient l’équipe, sans donnée de participant', async () => {
    const r = await actions.deciderProposition(ENTREPRISE, P_MESURE, 'retenue')
    expect(r).toEqual({ ok: true, equipePrevenue: true })
    expect(base.operations.find((o) => o.type === 'update')?.valeurs).toMatchObject({ statut: 'retenue', decidee_par: ADMIN })
    expect(whatsapp).toHaveBeenCalledTimes(1)
    const [telephone, message] = whatsapp.mock.calls[0]
    expect(telephone).toBe('24100000000')
    expect(message).toContain('Sobraga')
    expect(message).toContain('« Copilot logistique »')
    expect(message).toContain(`https://www.studia.academy/admin/entreprise/${ENTREPRISE}`)
  })

  it('retenir une formation du catalogue ne prévient personne', async () => {
    expect(await actions.deciderProposition(ENTREPRISE, P_DATA, 'retenue')).toEqual({ ok: true, equipePrevenue: false })
    expect(whatsapp).not.toHaveBeenCalled()
  })

  it('remettre en attente efface la décision', async () => {
    await actions.deciderProposition(ENTREPRISE, P_SECU, 'proposee')
    expect(base.operations.find((o) => o.type === 'update')?.valeurs).toEqual({ statut: 'proposee', decidee_par: null, decidee_le: null })
  })

  it('refuse une décision inconnue ou une proposition d’une autre entreprise', async () => {
    expect((await actions.deciderProposition(ENTREPRISE, P_DATA, 'validee' as never)).ok).toBe(false)
    base.tables.company_proposals[0].company_id = '00000000-0000-4000-8000-000000000000'
    expect(await actions.deciderProposition(ENTREPRISE, P_DATA, 'retenue')).toEqual({ ok: false, error: 'Proposition introuvable.' })
    expect(ecritures()).toEqual([])
  })

  it('sans numéro d’équipe : la décision est prise, personne n’est prévenu', async () => {
    vi.stubEnv('STUDIA_TEAM_PHONE', '')
    expect(await actions.deciderProposition(ENTREPRISE, P_MESURE, 'retenue')).toEqual({ ok: true, equipePrevenue: false })
  })
})

describe('ajouterProposition et lierFormation', () => {
  it('ajoute une formation du catalogue avec son titre officiel', async () => {
    expect(await actions.ajouterProposition(ENTREPRISE, { catalogue_ref: 'F1', titre: 'titre ignoré' })).toEqual({ ok: true })
    expect(base.operations.find((o) => o.type === 'insert')?.valeurs).toMatchObject({
      type: 'catalogue', catalogue_ref: 'F1', titre: 'IA générative au travail : produire 3× plus vite', origine: 'manuelle', cree_par: ADMIN,
    })
  })

  it('ajoute un besoin sur mesure, refuse un titre vide ou une référence inconnue', async () => {
    expect(await actions.ajouterProposition(ENTREPRISE, { titre: '  Copilot   quai ' })).toEqual({ ok: true })
    expect(base.operations.find((o) => o.type === 'insert')?.valeurs).toMatchObject({ type: 'sur_mesure', catalogue_ref: null, titre: 'Copilot quai' })
    expect((await actions.ajouterProposition(ENTREPRISE, { titre: ' ' })).ok).toBe(false)
    expect((await actions.ajouterProposition(ENTREPRISE, { catalogue_ref: 'F99' })).ok).toBe(false)
  })

  it('ajoute une formation en ligne du catalogue Studia Academy, déjà disponible', async () => {
    expect(await actions.ajouterProposition(ENTREPRISE, { formation_id: FORMATION, justification: ' Demandée par la DRH ' })).toEqual({ ok: true })
    expect(base.operations.find((o) => o.type === 'insert')?.valeurs).toEqual({
      company_id: ENTREPRISE, type: 'catalogue', catalogue_ref: `formation:${FORMATION}`, titre: 'Copilot pour la logistique',
      justification: 'Demandée par la DRH', origine: 'manuelle', formation_id: FORMATION, cree_par: ADMIN,
    })
  })

  it('refuse une formation sans code Studia Live', async () => {
    expect(await actions.ajouterProposition(ENTREPRISE, { formation_id: ANCIENNE })).toEqual({
      ok: false, error: 'Seules les formations qui portent un code Studia Live peuvent être proposées.',
    })
    expect(ecritures()).toEqual([])
  })

  it('refuse une formation en ligne inconnue ou mal formée', async () => {
    expect((await actions.ajouterProposition(ENTREPRISE, { formation_id: '12121212-1212-4121-8121-121212121212' })).ok).toBe(false)
    expect((await actions.ajouterProposition(ENTREPRISE, { formation_id: 'x' })).ok).toBe(false)
    expect(ecritures()).toEqual([])
  })

  it('signale un doublon', async () => {
    base.erreurInsertion = { code: '23505' }
    expect(await actions.ajouterProposition(ENTREPRISE, { catalogue_ref: 'F4' })).toEqual({
      ok: false, error: 'Cette formation est déjà proposée à l’entreprise.',
    })
  })

  it('relie une formation existante, refuse une formation inconnue', async () => {
    expect(await actions.lierFormation(ENTREPRISE, P_MESURE, FORMATION)).toEqual({ ok: true })
    const maj = base.operations.find((o) => o.type === 'update')
    expect(maj?.valeurs).toEqual({ formation_id: FORMATION })
    expect(maj?.filtres).toEqual({ id: P_MESURE, company_id: ENTREPRISE })

    base.operations = []
    expect((await actions.lierFormation(ENTREPRISE, P_MESURE, '12121212-1212-4121-8121-121212121212')).ok).toBe(false)
    expect((await actions.lierFormation(ENTREPRISE, P_MESURE, 'x')).ok).toBe(false)
    expect(ecritures()).toEqual([])
  })
})
