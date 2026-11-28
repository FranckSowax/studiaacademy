import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import {
  analyserParIA, anonymiserTexte, construireContexteIA, construireMessages, diagnostiquerReponse, lireReponseIA, MODELE_PAR_DEFAUT,
  PROMPT_SYSTEME,
  type FormationCatalogue,
} from './analyse-ia'

const F1 = '99999999-9999-4999-8999-999999999999'
const F2 = '88888888-8888-4888-8888-888888888888'
const ANCIENNE = '77777777-7777-4777-8777-777777777777'
const FORMATIONS: FormationCatalogue[] = [
  { id: F1, titre: 'Copilot au quotidien', description: 'Rédiger, résumer, préparer ses réunions.', niveau: 'Initiation', duree: '4 h', secteur: null, studia_live: true },
  { id: F2, titre: 'Excel pour le reporting', description: null, niveau: 'Intermédiaire', duree: '6 h', secteur: 'industrie', studia_live: true },
  // Sans code Studia Live : ancienne formation, jamais proposée.
  { id: ANCIENNE, titre: 'Ancienne formation bureautique', description: null, niveau: null, duree: null, secteur: null, studia_live: false },
]

const donnees = () =>
  ({
    indicateurs: {
      indice: 59, synthese: 'Bonne session, merci à Awa pour son aide.',
      acquisition: { reussite_moy: 45 }, engagement: { participation_moy: 52 },
      satisfaction: { moyenne: 4.6, verbatims: [{ titre: 'Ce que vous retenez', textes: ['Très concret', 'Écrivez-moi : jean.ondo@sobraga.ga'] }] },
      themes: [{ titre: 'Rédiger un prompt', taux: 38, questions: [{ titre: 'Donner du contexte', taux: 30, nb: 30 }] }],
      recommandations: [{ type: 'priorite', axe: 'Prompts', texte: 'Revoir la structure d’un prompt avec Jean.' }],
      impact: { exercices: [{ titre: 'Compte rendu de réunion', n: 20, sans: 45, avec: 12, gain: 73 }] },
    },
    participants: [
      {
        id: 'p1', prenom: 'Awa', email: 'awa.ndong@sobraga.ga', academy_user_id: 'u1',
        reponses: [
          { activite_id: 'q1', ordre: 1, type: 'qcm', titre: 'Un bon prompt', texte: 'B — juste', correct: true },
          { activite_id: 'o1', ordre: 2, type: 'ouverte', titre: 'Votre plus grande perte de temps', texte: 'Les rapports de quart, demandez à Awa. Tel 077 12 34 56', correct: null },
        ],
      },
      {
        id: 'p2', prenom: 'Jean', email: 'jean.ondo@sobraga.ga', academy_user_id: null,
        reponses: [
          { activite_id: 'q1', ordre: 1, type: 'qcm', titre: 'Un bon prompt', texte: 'A — faux', correct: false },
          { activite_id: 'o1', ordre: 2, type: 'ouverte', titre: 'Votre plus grande perte de temps', texte: 'Les rapports de quart, demandez à Awa. Tel 077 12 34 56', correct: null },
        ],
      },
    ],
    reponses_anonymes: [{ activite_id: 'n1', ordre: 3, type: 'nuage', titre: 'Un mot', reponses: ['utile', 'rapide'] }],
  }) as unknown as DonneesSessionLive

const contexte = () =>
  construireContexteIA({
    entreprise: { secteur: 'Agroalimentaire', effectif_estime: '250', ville: 'Libreville' },
    sessions: [{ titre: 'Atelier IA copilot', formation: 'Atelier', date: '2026-11-20', donnees: donnees() }, { titre: 'Sans détail', formation: null, date: null, donnees: null }],
    formations: FORMATIONS,
  })

const reponseValide = {
  synthese: 'Les équipes ont bien participé. Les prompts restent à travailler.',
  points_forts: ['Satisfaction de 4,6 sur 5.'],
  axes_de_progres: ['Thème « Rédiger un prompt » à 38 %.'],
  formations: [
    { type: 'en_ligne', ref: 'a1', titre: 'x', pourquoi: 'Les prompts sont à 38 %.', objectifs: ['Structurer un prompt'], format: 'journee', public: 'Tous les cadres', priorite: 1 },
    { type: 'catalogue', ref: 'A2', titre: 'ignoré', pourquoi: 'Le reporting prend du temps.', objectifs: [], format: 'atelier_metier', public: 'Production', priorite: 2 },
    { type: 'entreprise', ref: 'F4', titre: 'Data & tableaux de bord', pourquoi: 'Ancien catalogue.', objectifs: [], format: null, public: null, priorite: 2 },
    { type: 'sur_mesure', ref: null, titre: 'Sur mesure : Rapports de quart avec Copilot', pourquoi: 'Perte de temps citée par le groupe.', objectifs: ['Gagner du temps'], format: 'demi_journee', public: 'Chefs de quart', priorite: 1 },
    { type: 'en_ligne', ref: 'A99', titre: 'Formation inventée', pourquoi: 'Référence inconnue.', objectifs: [], format: 'format_inconnu', public: null, priorite: 9 },
    { type: 'en_ligne', ref: 'A1', titre: 'doublon', pourquoi: 'Doublon.', objectifs: [], format: null, public: null, priorite: 3 },
    { type: 'sur_mesure', ref: null, titre: 'Sans justification', pourquoi: '', objectifs: [], format: null, public: null, priorite: 2 },
  ],
}

describe('anonymiserTexte', () => {
  it('retire e-mails, téléphones et prénoms des participants', () => {
    expect(anonymiserTexte('Voir avec Awa (awa.ndong@sobraga.ga, +241 07 71 23 45 67) ou jean.', ['Awa', 'Jean'])).toBe(
      'Voir avec [participant] ([e-mail], [téléphone]) ou [participant].',
    )
  })

  it('ne coupe pas un mot qui contient un prénom, ignore les prénoms trop courts', () => {
    expect(anonymiserTexte('Un awareness training pour Al', ['Awa', 'Al'])).toBe('Un awareness training pour Al')
  })

  it('tolère une valeur non textuelle et tronque', () => {
    expect(anonymiserTexte(null, [])).toBe('')
    expect(anonymiserTexte({ texte: 'ok' }, [])).toBe('ok')
    expect(anonymiserTexte('a'.repeat(500), []).length).toBe(240)
  })
})

describe('construireContexteIA', () => {
  const c = contexte()
  const json = JSON.stringify(c.contexte)

  it('n’envoie aucune identité : ni prénom, ni e-mail, ni téléphone, ni identifiant', () => {
    expect(json).not.toMatch(/Awa|Jean|sobraga\.ga|077 12|"p1"|"u1"|academy_user_id|"email"|"prenom"/)
    expect(json).toContain('[participant]')
    expect(json).toContain('[téléphone]')
  })

  it('n’envoie ni le nom de l’entreprise ni les identifiants de formation', () => {
    expect(c.contexte.entreprise).toEqual({ secteur: 'Agroalimentaire', effectif: '250', ville: 'Libreville' })
    expect(json).not.toContain(F1)
    expect(c.references.get('A1')?.id).toBe(F1)
    expect(c.references.get('A2')?.id).toBe(F2)
  })

  it('inclut les réponses : répartition des QCM, réponses ouvertes dédoublonnées, activités anonymes, commentaires', () => {
    const session = (c.contexte.sessions as { activites: { titre: string; reponses: unknown[] }[]; commentaires_de_satisfaction: unknown[] }[])[0]
    expect(c.sessions).toBe(1)
    expect(session.activites.map((a) => a.titre)).toEqual(['Un bon prompt', 'Votre plus grande perte de temps', 'Un mot'])
    expect(session.activites[0].reponses).toEqual([{ reponse: 'B — juste', nombre: 1 }, { reponse: 'A — faux', nombre: 1 }])
    expect(session.activites[1].reponses).toHaveLength(1)
    expect(session.activites[2].reponses).toEqual(['utile', 'rapide'])
    expect(json).toContain('Très concret')
  })

  it('ne fournit que les formations qui portent un code Studia Live, plus les formats en présentiel', () => {
    expect(json).toContain('Copilot au quotidien')
    expect(json).toContain('Excel pour le reporting')
    expect(json).not.toContain('Ancienne formation bureautique')
    expect(c.references.size).toBe(2)
    // L'ancien catalogue entreprise (F1…F8) n'est plus envoyé.
    expect(json).not.toMatch(/"ref":"F\d"|catalogue_formations_entreprise|piloter par les chiffres/)
    expect(json).toContain('"code":"atelier_metier"')
    expect(json).not.toMatch(/prix|fcfa/i)
  })

  it('réduit le nombre de réponses plutôt que de dépasser le budget', () => {
    const d = donnees()
    d.reponses_anonymes = Array.from({ length: 40 }, (_, n) => ({
      activite_id: `n${n}`, ordre: 10 + n, type: 'ouverte', titre: `Question ${n}`,
      reponses: Array.from({ length: 60 }, (_, m) => `Réponse numéro ${m} `.repeat(8)),
    }))
    const gros = construireContexteIA({ entreprise: { secteur: null, effectif_estime: null, ville: null }, sessions: [{ titre: 'S', formation: null, date: null, donnees: d }], formations: [] })
    expect(JSON.stringify(gros.contexte).length).toBeLessThan(60_000)
    expect(gros.sessions).toBe(1)
  })
})

describe('prompt', () => {
  it('interdit les citations, les noms, les références inventées et les prix', () => {
    for (const regle of ['Ne cite jamais une réponse mot pour mot', 'ne désigne jamais une personne', 'N\'invente aucune référence', 'Pas de prix', 'secteur']) {
      expect(PROMPT_SYSTEME).toContain(regle)
    }
    const messages = construireMessages({ a: 1 })
    expect(messages.map((m) => m.role)).toEqual(['system', 'user'])
    expect(messages[1].content).toBe('{"a":1}')
  })
})

describe('lireReponseIA', () => {
  const refs = contexte().references

  it('valide la réponse et rattache les références aux vrais catalogues', () => {
    const a = lireReponseIA('```json\n' + JSON.stringify(reponseValide) + '\n```', refs)
    expect(a?.synthese).toContain('Les équipes ont bien participé')
    expect(a?.propositions.map((p) => [p.type, p.catalogue_ref, p.titre, p.score])).toEqual([
      ['catalogue', `formation:${F1}`, 'Copilot au quotidien', 30],
      ['catalogue', `formation:${F2}`, 'Excel pour le reporting', 20],
      // Référence de l'ancien catalogue : requalifiée en sur mesure.
      ['sur_mesure', null, 'Sur mesure : Data & tableaux de bord', 20],
      ['sur_mesure', null, 'Sur mesure : Rapports de quart avec Copilot', 30],
      // Référence inconnue : jamais une formation du catalogue, requalifiée en sur mesure.
      ['sur_mesure', null, 'Sur mesure : Formation inventée', 20],
    ])
    expect(a?.propositions[0]).toMatchObject({ formation_id: F1, details: { format: 'journee', objectifs: ['Structurer un prompt'], public: 'Tous les cadres' } })
    expect(a?.propositions[1].details.format).toBe('atelier_metier')
    expect(a?.propositions[4].details.format).toBeNull()
  })

  it.each([
    ['pas du JSON', 'Désolé, je ne peux pas.'],
    ['JSON cassé', '{ "synthese": "x", "formations": [ '],
    ['sans liste de formations', JSON.stringify({ synthese: 'x' })],
    ['sans formation exploitable', JSON.stringify({ synthese: 'x', formations: [{ type: 'sur_mesure', titre: '', pourquoi: 'y' }] })],
  ])('refuse une réponse %s', (_cas, contenu) => {
    expect(lireReponseIA(contenu, refs)).toBeNull()
  })

  it('récupère une réponse coupée par la limite de longueur : les formations complètes sont gardées', () => {
    const complet = JSON.stringify(reponseValide)
    // Coupure au milieu de la 3e formation : les deux premières sont entières.
    const coupe = complet.slice(0, complet.indexOf('Rapports de quart') + 10)
    expect(() => JSON.parse(coupe)).toThrow()
    const a = lireReponseIA(coupe, refs)
    expect(a?.synthese).toContain('Les équipes ont bien participé')
    expect(a?.propositions.map((p) => p.catalogue_ref)).toEqual([`formation:${F1}`, `formation:${F2}`, null])
    expect(diagnostiquerReponse(coupe)).toBe('ok')
  })

  it('accepte des formations sans synthèse, et des clés voisines de celles demandées', () => {
    const variante = {
      propositions: [{ type: 'catalogue', reference: 'A2', justification: 'Mots de passe partagés dans le groupe.', objectifs: ['Créer un mot de passe solide'] }],
      forces: ['Bonne participation.'],
      axes: ['Sécurité à reprendre.'],
    }
    const a = lireReponseIA(JSON.stringify(variante), refs)
    expect(a).toMatchObject({ synthese: '', points_forts: ['Bonne participation.'], axes_de_progres: ['Sécurité à reprendre.'] })
    expect(a?.propositions[0]).toMatchObject({ type: 'catalogue', catalogue_ref: `formation:${F2}`, justification: 'Mots de passe partagés dans le groupe.' })
  })

  it('se fie à la référence, pas au type annoncé', () => {
    const a = lireReponseIA(
      JSON.stringify({
        synthese: 's',
        formations: [
          { type: 'sur_mesure', ref: 'A2', titre: 'x', pourquoi: 'Reporting.' },
          { type: 'en_ligne', ref: 'F1', titre: 'y', pourquoi: 'Initiation.' },
        ],
      }),
      refs,
    )
    expect(a?.propositions.map((p) => [p.type, p.catalogue_ref])).toEqual([['catalogue', `formation:${F2}`], ['sur_mesure', null]])
  })

  it('diagnostique une réponse inutilisable sans en révéler le contenu', () => {
    expect(diagnostiquerReponse('')).toBe('vide')
    expect(diagnostiquerReponse('   \n')).toBe('vide')
    expect(diagnostiquerReponse('Désolé, je ne peux pas.')).toBe('json_illisible')
    expect(diagnostiquerReponse('{"synthese":"x"}')).toBe('sans_formation')
    expect(diagnostiquerReponse(JSON.stringify(reponseValide))).toBe('ok')
  })

  it('borne les longueurs et le nombre de propositions', () => {
    const longue = {
      synthese: 's'.repeat(5000), points_forts: Array.from({ length: 9 }, () => 'p'.repeat(900)), axes_de_progres: 'pas une liste',
      formations: Array.from({ length: 12 }, (_, n) => ({ type: 'sur_mesure', titre: `Formation ${n}`, pourquoi: 'w'.repeat(2000), objectifs: Array.from({ length: 9 }, () => 'o'), priorite: 2 })),
    }
    const a = lireReponseIA(JSON.stringify(longue), refs)
    expect(a?.synthese.length).toBe(1200)
    expect(a?.points_forts).toHaveLength(4)
    expect(a?.axes_de_progres).toEqual([])
    expect(a?.propositions).toHaveLength(6)
    expect(a?.propositions[0].justification.length).toBe(600)
    expect(a?.propositions[0].details.objectifs).toHaveLength(4)
  })
})

describe('analyserParIA', () => {
  const fauxFetch = vi.fn()
  const erreurs = vi.fn()
  const openRouter = (contenu: string, status = 200) =>
    new Response(JSON.stringify({ choices: [{ message: { content: contenu } }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.001 } }), { status })

  beforeEach(() => {
    vi.stubEnv('OPENROUTER_API_KEY', 'cle-de-test')
    vi.stubEnv('ENTREPRISE_ANALYSIS_MODEL', '')
    vi.stubGlobal('fetch', fauxFetch)
    vi.spyOn(console, 'error').mockImplementation(erreurs)
    fauxFetch.mockReset()
    erreurs.mockReset()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('appelle OpenRouter avec le modèle Z.ai flash et un contexte sans identité', async () => {
    fauxFetch.mockResolvedValue(openRouter(JSON.stringify(reponseValide)))
    const r = await analyserParIA(contexte())
    expect(r.analyse?.propositions).toHaveLength(5)
    expect('modele' in r && r.modele).toBe(MODELE_PAR_DEFAUT)

    const [url, init] = fauxFetch.mock.calls[0]
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
    const corps = JSON.parse(init.body)
    expect(corps.model).toBe('z-ai/glm-5.3-flash')
    expect(init.body).not.toMatch(/Awa|Jean|sobraga\.ga/)
    // Assez de place pour répondre, JSON demandé, raisonnement réduit et exclu de la réponse.
    expect(corps.max_tokens).toBe(8000)
    expect(corps.response_format).toEqual({ type: 'json_object' })
    expect(corps.reasoning).toEqual({ effort: 'low', exclude: true })
  })

  it('respecte ENTREPRISE_ANALYSIS_MODEL', async () => {
    vi.stubEnv('ENTREPRISE_ANALYSIS_MODEL', 'z-ai/glm-4.7-flash')
    fauxFetch.mockResolvedValue(openRouter(JSON.stringify(reponseValide)))
    await analyserParIA(contexte())
    expect(JSON.parse(fauxFetch.mock.calls[0][1].body).model).toBe('z-ai/glm-4.7-flash')
  })

  it('sans clé, sans session, en panne ou hors contrat : null, sans jamais lever ni journaliser le contenu', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '')
    expect(await analyserParIA(contexte())).toEqual({ analyse: null, raison: 'non_configure' })
    vi.stubEnv('OPENROUTER_API_KEY', 'cle-de-test')

    const vide = construireContexteIA({ entreprise: { secteur: null, effectif_estime: null, ville: null }, sessions: [], formations: [] })
    expect(await analyserParIA(vide)).toEqual({ analyse: null, raison: 'aucune_session' })
    expect(fauxFetch).not.toHaveBeenCalled()

    fauxFetch.mockResolvedValue(openRouter('', 500))
    expect(await analyserParIA(contexte())).toEqual({ analyse: null, raison: 'appel' })
    fauxFetch.mockRejectedValue(new TypeError('fetch failed'))
    expect(await analyserParIA(contexte())).toEqual({ analyse: null, raison: 'appel' })
    fauxFetch.mockResolvedValue(openRouter('Je ne peux pas répondre.'))
    expect(await analyserParIA(contexte())).toEqual({ analyse: null, raison: 'reponse' })
    // Le journal dit pourquoi, sans le contenu.
    expect(String(erreurs.mock.calls.at(-1)?.[0])).toMatch(/hors contrat \(json_illisible, fin=inconnue, 24 caractères, 5 jetons\)/)
    expect(JSON.stringify(erreurs.mock.calls)).not.toMatch(/rapports de quart|Très concret|Je ne peux pas/)
  })
})
