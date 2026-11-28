import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Décisions de la direction depuis son bilan, sondage des équipes et
 * vote d'un salarié : ces actions sont ouvertes sans compte, donc tout
 * repose sur la validation du jeton côté serveur.
 * Faux client Supabase, faux limiteur, faux cookies, faux WhatsApp.
 */

const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const AUTRE = '00000000-0000-4000-8000-000000000000'
const P1 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const P2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const FORMATION = '99999999-9999-4999-8999-999999999999'
const SONDAGE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const jarre = new Map<string, string>()
const cookiesPoses = vi.fn()
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (nom: string) => (nom === 'x-forwarded-for' ? '41.158.0.1' : null) }),
  cookies: async () => ({
    get: (nom: string) => (jarre.has(nom) ? { name: nom, value: jarre.get(nom) } : undefined),
    has: (nom: string) => jarre.has(nom),
    set: (nom: string, valeur: string, options: unknown) => {
      jarre.set(nom, valeur)
      cookiesPoses(nom, options)
    },
  }),
}))

const quota = { permis: true, cles: [] as string[] }
vi.mock('@/lib/security/rate-limit', () => ({
  consumeRateLimit: async (cle: string) => {
    quota.cles.push(cle)
    return quota.permis
  },
  currentClientIp: async () => '41.158.0.1',
}))

const whatsapp = vi.fn()
vi.mock('@/lib/whatsapp', () => ({
  sendWhatsApp: async (telephone: string, message: string) => {
    whatsapp(telephone, message)
    return true
  },
}))

interface Operation {
  table: string
  type: 'select' | 'insert' | 'update'
  valeurs?: Record<string, unknown>
  filtres: Record<string, unknown>
}
const base = { tables: {} as Record<string, Record<string, unknown>[]>, operations: [] as Operation[] }

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const op: Operation = { table, type: 'select', filtres: {} }
      base.operations.push(op)
      const lignes = () =>
        (base.tables[table] ?? []).filter((l) =>
          Object.entries(op.filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(l[c]) : l[c] === v)),
        )
      const resultat = () => {
        if (op.type === 'insert') {
          // L'insertion est visible des lectures suivantes, comme en base.
          base.tables[table] = [...(base.tables[table] ?? []), { id: SONDAGE, ...op.valeurs }]
          return { data: [op.valeurs], error: null }
        }
        return { data: lignes(), error: null }
      }
      const requete = {
        select: () => requete,
        limit: () => requete,
        eq(colonne: string, valeur: unknown) {
          op.filtres[colonne] = valeur
          return requete
        },
        in(colonne: string, valeurs: unknown[]) {
          op.filtres[colonne] = valeurs
          return requete
        },
        insert(valeurs: Record<string, unknown>) {
          op.type = 'insert'
          op.valeurs = valeurs
          return requete
        },
        update(valeurs: Record<string, unknown>) {
          op.type = 'update'
          op.valeurs = valeurs
          return requete
        },
        maybeSingle: async () => ({ data: resultat().data[0] ?? null, error: null }),
        then: (suite: (r: { data: unknown; error: unknown }) => unknown) => suite(resultat()),
      }
      return requete
    },
  }),
}))

const actions = await import('./bilan-public-actions')
const { empreinteJeton, genererJeton } = await import('./bilan-jeton')
const { compterVotes, construireContenuSondage, lireContenuSondage, phraseResultats } = await import('./sondage')
const { lireEtatFormations, lireSondagePublic } = await import('./sondage-acces')
const { composerEmailBilan, lireBilanConserve } = await import('./bilan')
const { createAdminClient } = await import('@/lib/supabase/admin')

const JETON_BILAN = genererJeton()
const JETON_SONDAGE = genererJeton()

const formation = (surcharge: Record<string, unknown> = {}) => ({
  type: 'catalogue', titre: 'Copilot au quotidien', justification: 'Prompts à 38 %.', format: null, duree: null, niveau: null,
  disponible: true, objectifs: ['Structurer un prompt'], public: 'Tous les cadres', cover: '/covers/copilot.jpg', proposition_id: P1, ...surcharge,
})
const contenuBilan = () => ({
  version: 1, entreprise: 'Sobraga', genere_le: '2026-11-28T12:00:00Z',
  indicateurs: { sessions: 1, participations: 38, indice: 59, reussite: 45, participation: 52, satisfaction: 4.6 },
  // La 3e formation vient d'un bilan envoyé avant cette possibilité : elle n'est pas reliée à une proposition.
  formations: [formation(), formation({ type: 'sur_mesure', titre: 'Rapports de quart', proposition_id: P2, cover: null }), formation({ titre: 'Ancienne', proposition_id: null })],
})
const rapport = (surcharge: Record<string, unknown> = {}) => ({
  company_id: ENTREPRISE, jeton_hash: empreinteJeton(JETON_BILAN), contenu: contenuBilan(), envoye: true,
  expire_le: '2099-01-01T00:00:00Z', revoque_le: null, ...surcharge,
})

const ecritures = () => base.operations.filter((o) => o.type !== 'select')

beforeEach(() => {
  vi.stubEnv('STUDIA_TEAM_PHONE', '24100000000')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  jarre.clear()
  cookiesPoses.mockReset()
  whatsapp.mockReset()
  quota.permis = true
  quota.cles = []
  base.operations = []
  base.tables = {
    company_reports: [rapport()],
    company_profiles: [{ id: ENTREPRISE, nom_entreprise: 'Sobraga' }],
    company_proposals: [
      { id: P1, company_id: ENTREPRISE, titre: 'Copilot au quotidien', justification: 'Prompts à 38 %.', details: { objectifs: ['Structurer un prompt'], format: 'atelier_ia', public: 'Tous les cadres' }, formation_id: FORMATION, decision_client: null, decision_client_le: null },
      { id: P2, company_id: ENTREPRISE, titre: 'Sur mesure : Rapports de quart', justification: null, details: null, formation_id: null, decision_client: null, decision_client_le: null },
    ],
    formations: [{ id: FORMATION, titre: 'Copilot au quotidien', sous_titre: 'Gagnez du temps chaque jour.', objectifs: ['Objectif de la fiche'], duree_estimee: '4 h', niveau: 'Initiation', cover_image: '/covers/copilot.jpg', prix_fcfa: 75000 }],
    company_surveys: [],
    company_survey_votes: [],
  }
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('e-mail : boutons sous chaque formation', () => {
  const bilan = () => lireBilanConserve(contenuBilan())!
  const lien = `https://www.studia.academy/bilan/${JETON_BILAN}`

  it('trois boutons par formation reliée, qui mènent à la page du bilan avec la demande', () => {
    const mail = composerEmailBilan({ bilan: bilan(), directionNom: null, lien, expireLe: null, siteUrl: 'https://www.studia.academy' })
    for (const [n, action, libelle] of [[0, 'retenir', 'Retenir'], [0, 'ecarter', 'Écarter'], [0, 'sonder', 'Sonder l’équipe'], [1, 'retenir', 'Retenir']] as const) {
      expect(mail.html).toContain(`<a href="${lien}?f=${n}&amp;a=${action}#formation-${n}"`)
      expect(mail.html).toContain(`>${libelle}</a>`)
    }
    // Formation d'un ancien bilan, sans proposition : présentée, sans bouton.
    expect(mail.html).not.toContain('?f=2&amp;a=')
  })

  it('aperçu sans lien : les boutons sont montrés mais ne mènent nulle part', () => {
    const apercu = composerEmailBilan({ bilan: bilan(), directionNom: null, lien: null, expireLe: null })
    expect(apercu.html).toContain('>Retenir</span>')
    expect(apercu.html).not.toContain('href=')
  })
})

describe('deciderFormationClient', () => {
  it('enregistre la décision de la direction sur la proposition du bilan, et prévient l’équipe', async () => {
    expect(await actions.deciderFormationClient(JETON_BILAN, 0, 'retenue')).toEqual({ ok: true, decision: 'retenue' })
    const maj = ecritures()[0]
    expect(maj).toMatchObject({ table: 'company_proposals', type: 'update', filtres: { id: P1, company_id: ENTREPRISE } })
    expect(maj.valeurs?.decision_client).toBe('retenue')
    expect(typeof maj.valeurs?.decision_client_le).toBe('string')
    expect(whatsapp).toHaveBeenCalledWith('24100000000', 'Sobraga : la direction a retenu la formation « Copilot au quotidien ».')
  })

  it('écarter, puis retirer sa décision', async () => {
    expect(await actions.deciderFormationClient(JETON_BILAN, 1, 'ecartee')).toEqual({ ok: true, decision: 'ecartee' })
    expect(whatsapp.mock.calls[0][1]).toContain('a écarté la formation « Rapports de quart »')
    base.operations = []
    expect(await actions.deciderFormationClient(JETON_BILAN, 1, null)).toEqual({ ok: true, decision: null })
    expect(ecritures()[0].valeurs).toEqual({ decision_client: null, decision_client_le: null })
    expect(whatsapp).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['jeton inconnu', () => actions.deciderFormationClient(genererJeton(), 0, 'retenue')],
    ['jeton mal formé', () => actions.deciderFormationClient('../../admin', 0, 'retenue')],
    ['position hors du bilan', () => actions.deciderFormationClient(JETON_BILAN, 9, 'retenue')],
    ['position négative', () => actions.deciderFormationClient(JETON_BILAN, -1, 'retenue')],
    ['position non entière', () => actions.deciderFormationClient(JETON_BILAN, 0.5, 'retenue')],
    ['formation sans proposition', () => actions.deciderFormationClient(JETON_BILAN, 2, 'retenue')],
  ])('refuse : %s', async (_cas, appeler) => {
    expect(await appeler()).toEqual({ ok: false, error: 'Ce lien n’est plus valable.' })
    expect(ecritures()).toEqual([])
    expect(whatsapp).not.toHaveBeenCalled()
  })

  it.each([
    ['bilan révoqué', { revoque_le: '2026-11-27T10:00:00Z' }],
    ['bilan expiré', { expire_le: '2020-01-01T00:00:00Z' }],
    ['e-mail jamais parti', { envoye: false }],
  ])('refuse un %s', async (_cas, surcharge) => {
    base.tables.company_reports = [rapport(surcharge)]
    expect((await actions.deciderFormationClient(JETON_BILAN, 0, 'retenue')).ok).toBe(false)
    expect(ecritures()).toEqual([])
  })

  it('refuse si la proposition n’appartient plus à l’entreprise du bilan', async () => {
    base.tables.company_proposals[0].company_id = AUTRE
    expect((await actions.deciderFormationClient(JETON_BILAN, 0, 'retenue')).ok).toBe(false)
    expect(ecritures()).toEqual([])
  })

  it('refuse un choix inconnu et respecte le limiteur d’appels', async () => {
    expect(await actions.deciderFormationClient(JETON_BILAN, 0, 'validee' as never)).toEqual({ ok: false, error: 'Choix inconnu.' })
    quota.permis = false
    expect((await actions.deciderFormationClient(JETON_BILAN, 0, 'retenue')).ok).toBe(false)
    expect(quota.cles).toEqual(['bilan-decision:41.158.0.1'])
    expect(ecritures()).toEqual([])
  })
})

describe('ouvrirSondageClient', () => {
  it('ouvre le sondage avec une présentation sans prix, et redonne le même lien ensuite', async () => {
    const r = await actions.ouvrirSondageClient(JETON_BILAN, 0)
    if (!r.ok) throw new Error(r.error)
    expect(r.sondage).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const cree = ecritures().find((o) => o.table === 'company_surveys')?.valeurs
    expect(cree).toMatchObject({ company_id: ENTREPRISE, proposition_id: P1, jeton: r.sondage })
    expect(cree?.contenu).toEqual({
      version: 1, entreprise: 'Sobraga', titre: 'Copilot au quotidien', cover: '/covers/copilot.jpg',
      accroche: 'Gagnez du temps chaque jour.', objectifs: ['Structurer un prompt'], format: 'Atelier d’initiation IA', duree: '2 h',
      niveau: 'Initiation', public: 'Tous les cadres',
    })
    expect(JSON.stringify(cree)).not.toMatch(/prix|fcfa|75000/i)

    base.operations = []
    expect(await actions.ouvrirSondageClient(JETON_BILAN, 0)).toEqual({ ok: true, sondage: r.sondage })
    expect(ecritures()).toEqual([])
  })

  it('refuse un lien invalide', async () => {
    expect((await actions.ouvrirSondageClient(genererJeton(), 0)).ok).toBe(false)
    expect((await actions.ouvrirSondageClient(JETON_BILAN, 2)).ok).toBe(false)
    expect(ecritures()).toEqual([])
  })
})

describe('présentation et décompte', () => {
  it('formation sur mesure sans fiche : objectifs de l’analyse, pas de couverture', () => {
    const c = construireContenuSondage({
      entreprise: 'Sobraga',
      proposition: { titre: 'Sur mesure : Rapports de quart', details: { objectifs: ['Rédiger un rapport', '', 3], format: 'demi_journee', public: 'Chefs de quart' } },
    })
    expect(c).toMatchObject({ titre: 'Rapports de quart', cover: null, objectifs: ['Rédiger un rapport'], format: 'Demi-journée', duree: '3 h 30', public: 'Chefs de quart' })
  })

  it('formation du catalogue sans objectifs d’analyse : ceux de la fiche', () => {
    const c = construireContenuSondage({ entreprise: 'X', proposition: { titre: 'T' }, formation: { titre: 'Fiche', objectifs: ['Objectif de la fiche'], cover_image: 'javascript:alert(1)' } })
    expect(c).toMatchObject({ titre: 'Fiche', objectifs: ['Objectif de la fiche'], cover: null })
  })

  it('relit une présentation conservée et refuse une autre forme', () => {
    expect(lireContenuSondage({ version: 1, titre: 'T', objectifs: ['a', 2] })).toMatchObject({ titre: 'T', objectifs: ['a'], cover: null })
    expect(lireContenuSondage({ version: 2, titre: 'T' })).toBeNull()
    expect(lireContenuSondage({ version: 1, titre: ' ' })).toBeNull()
  })

  it('compte et formule les résultats', () => {
    expect(compterVotes([{ interesse: true }, { interesse: false }, { interesse: true }])).toEqual({ interesses: 2, pas_interesses: 1 })
    expect(phraseResultats({ interesses: 12, pas_interesses: 3 })).toBe('12 intéressés, 3 pas intéressés')
    expect(phraseResultats({ interesses: 1, pas_interesses: 1 })).toBe('1 intéressé, 1 pas intéressé')
    expect(phraseResultats({ interesses: 0, pas_interesses: 0 })).toBe('Aucune réponse pour l’instant')
  })
})

describe('voterSondage', () => {
  const ouvrir = (surcharge: Record<string, unknown> = {}) => {
    base.tables.company_surveys = [
      { id: SONDAGE, company_id: ENTREPRISE, proposition_id: P1, jeton: JETON_SONDAGE, ouvert: true, contenu: { version: 1, entreprise: 'Sobraga', titre: 'Copilot au quotidien' }, ...surcharge },
    ]
  }

  it('enregistre un vote sans aucune identité, puis ne compte pas deux fois le même navigateur', async () => {
    ouvrir()
    // Le décompte à jour revient avec la réponse : il s'affiche sur le lien partagé.
    expect(await actions.voterSondage(JETON_SONDAGE, true)).toEqual({ ok: true, deja: false, resultats: { interesses: 1, pas_interesses: 0 } })
    expect(ecritures()).toEqual([{ table: 'company_survey_votes', type: 'insert', filtres: {}, valeurs: { survey_id: SONDAGE, interesse: true } }])
    expect(cookiesPoses).toHaveBeenCalledWith(`sv_${SONDAGE}`, expect.objectContaining({ httpOnly: true, secure: true, path: '/sondage' }))

    base.operations = []
    expect(await actions.voterSondage(JETON_SONDAGE, false)).toEqual({ ok: true, deja: true, resultats: { interesses: 1, pas_interesses: 0 } })
    expect(ecritures()).toEqual([])
  })

  it('refuse un jeton inconnu ou mal formé, un sondage fermé, une réponse qui n’est pas oui ou non', async () => {
    ouvrir()
    expect((await actions.voterSondage(genererJeton(), true)).ok).toBe(false)
    expect((await actions.voterSondage('abc', true)).ok).toBe(false)
    expect((await actions.voterSondage(JETON_SONDAGE, 'oui' as never)).ok).toBe(false)
    ouvrir({ ouvert: false })
    expect((await actions.voterSondage(JETON_SONDAGE, true)).ok).toBe(false)
    expect(ecritures()).toEqual([])
  })

  it('respecte le limiteur, par adresse et par sondage', async () => {
    ouvrir()
    quota.permis = false
    expect((await actions.voterSondage(JETON_SONDAGE, true)).ok).toBe(false)
    expect(quota.cles).toEqual([`sondage-ip:${SONDAGE}:41.158.0.1`])
    expect(ecritures()).toEqual([])
  })

  it('la page publique ne sert qu’un sondage ouvert au bon jeton', async () => {
    ouvrir()
    const admin = createAdminClient() as never
    base.tables.company_survey_votes = [{ survey_id: SONDAGE, interesse: true }, { survey_id: SONDAGE, interesse: false }, { survey_id: 'autre', interesse: true }]
    const lu = await lireSondagePublic(admin, JETON_SONDAGE)
    expect(lu?.contenu.titre).toBe('Copilot au quotidien')
    // Les résultats de ce sondage seulement, sous forme de compteurs.
    expect(lu?.resultats).toEqual({ interesses: 1, pas_interesses: 1 })
    expect(await lireSondagePublic(admin, genererJeton())).toBeNull()
    base.operations = []
    expect(await lireSondagePublic(admin, '../../admin')).toBeNull()
    expect(base.operations).toEqual([])
  })
})

describe('lireEtatFormations', () => {
  it('rassemble la décision de la direction, le sondage et ses résultats', async () => {
    base.tables.company_proposals[0] = { ...base.tables.company_proposals[0], decision_client: 'retenue', decision_client_le: '2026-11-29T08:00:00Z' }
    base.tables.company_surveys = [{ id: SONDAGE, proposition_id: P1, jeton: JETON_SONDAGE }]
    base.tables.company_survey_votes = [
      { survey_id: SONDAGE, interesse: true }, { survey_id: SONDAGE, interesse: true }, { survey_id: SONDAGE, interesse: false },
    ]
    const etats = await lireEtatFormations(createAdminClient() as never, [P1, P2, P1])
    expect(etats[P1]).toEqual({
      decision: 'retenue', decidee_le: '2026-11-29T08:00:00Z', sondage: JETON_SONDAGE, resultats: { interesses: 2, pas_interesses: 1 },
    })
    expect(etats[P2]).toEqual({ decision: null, decidee_le: null, sondage: null, resultats: { interesses: 0, pas_interesses: 0 } })
    expect(await lireEtatFormations(createAdminClient() as never, [])).toEqual({})
  })
})
