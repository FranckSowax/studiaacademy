import { beforeEach, describe, expect, it } from 'vitest'
import { contenuLisible, lireReponses, PLAFOND_REPONSES, TAILLE_PAGE } from './reponses-lecture'

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'

const contenu = (n: number) => ({
  v: 1, cid: `cid-${n}`, dept: 'maint', deptLibre: '', famille: null, fonction: `Technicien ${n}`, level: 1,
  tasks: [{ id: 'emails', label: 'E-mails', freq: 'jour', dur: 'd22', source: [], pain: [], format: null, audience: [], wish: [], ideal: '', custom: false, hours: 84, potential: 40 }],
  interests: [], formatPref: [], brakes: [], question: '', totalHours: 84,
})

const ligne = (n: number, valeurs: Record<string, unknown> = {}) => ({
  id: `r-${n}`, departement_id: 'maint', departement_libre: null, contenu: contenu(n), total_heures: 84,
  incoherente: false, envois: 1, recue_le: new Date(1_700_000_000_000 + n * 1000).toISOString(), ...valeurs,
})

const etat = {
  lignes: [] as Record<string, unknown>[],
  /** Plages demandées, dans l'ordre. */
  plages: [] as [number, number][],
  /** Numéro (à partir de 1) de la lecture qui échoue ; 0 : aucune. */
  echecALaLecture: 0,
  filtres: [] as [string, unknown][],
  /** Tris de la dernière requête. */
  tris: [] as string[],
  colonnes: '',
  /** Nombre de lignes que le serveur accepte de rendre par requête, quelle que soit la plage demandée. */
  plafondServeur: Infinity,
}

const admin = {
  from(table: string) {
    expect(table).toBe('company_diagnostic_responses')
    const tris: string[] = []
    const requete = {
      select: (colonnes: string) => ((etat.colonnes = colonnes), requete),
      eq: (c: string, v: unknown) => (etat.filtres.push([c, v]), requete),
      order: (c: string) => (tris.push(c), requete),
      range: async (debut: number, fin: number) => {
        etat.plages.push([debut, fin])
        etat.tris = tris
        if (etat.plages.length === etat.echecALaLecture) return { data: null, error: { code: 'XX000' } }
        // Comme la base : les lignes sont triées sur les colonnes demandées avant d'être découpées.
        const triees = [...etat.lignes].sort((a, b) => {
          for (const c of tris) if (a[c] !== b[c]) return String(a[c]) < String(b[c]) ? -1 : 1
          return 0
        })
        return { data: triees.slice(debut, Math.min(fin + 1, debut + etat.plafondServeur)), error: null }
      },
    }
    return requete
  },
} as never

/** Identifiant à largeur fixe : l'ordre des identifiants suit alors celui des numéros. */
const rang = (n: number) => `r-${String(n).padStart(5, '0')}`
const serie = (taille: number) => Array.from({ length: taille }, (_, n) => ligne(n, { id: rang(n) }))
/** Ce que la lecture rend d'une ligne : la même, sans l'identifiant de navigateur. */
const sansCid = (l: Record<string, unknown>) => {
  const contenu = { ...(l.contenu as Record<string, unknown>) }
  delete contenu.cid
  return { ...l, contenu }
}

beforeEach(() => {
  etat.lignes = []
  etat.plages = []
  etat.echecALaLecture = 0
  etat.filtres = []
  etat.tris = []
  etat.colonnes = ''
  etat.plafondServeur = Infinity
})

describe('contenuLisible', () => {
  it('accepte un contenu enregistré par la collecte', () => {
    expect(contenuLisible(contenu(1))).toBe(true)
  })
  it('refuse tout ce qui n’a pas la forme minimale', () => {
    for (const v of [null, 'texte', 12, [], {}, { ...contenu(1), tasks: 'x' }, { ...contenu(1), fonction: 3 }, { ...contenu(1), level: '2' }]) {
      expect(contenuLisible(v)).toBe(false)
    }
  })
  it('refuse une tâche abîmée ou une liste qui n’en est pas une', () => {
    expect(contenuLisible({ ...contenu(1), tasks: [null] })).toBe(false)
    expect(contenuLisible({ ...contenu(1), tasks: [{ ...contenu(1).tasks[0], hours: 'beaucoup' }] })).toBe(false)
    expect(contenuLisible({ ...contenu(1), tasks: [{ ...contenu(1).tasks[0], pain: null }] })).toBe(false)
    expect(contenuLisible({ ...contenu(1), interests: null })).toBe(false)
    expect(contenuLisible({ ...contenu(1), question: 4 })).toBe(false)
  })
})

describe('lireReponses', () => {
  it('lit les réponses du diagnostic demandé, sans la colonne cid, jusqu’à une page vide', async () => {
    etat.lignes = [ligne(1), ligne(2)]
    const r = await lireReponses(admin, ID)
    expect(r).toEqual({ reponses: etat.lignes.map(sansCid), erreur: false, tronque: false, illisibles: 0 })
    expect(etat.filtres[0]).toEqual(['diagnostic_id', ID])
    expect(etat.colonnes.split(',').map((c) => c.trim())).not.toContain('cid')
    expect(etat.plages).toEqual([[0, TAILLE_PAGE - 1], [2, TAILLE_PAGE + 1]])
  })
  it('pagine sur l’identifiant seul : une colonne qui ne change jamais', async () => {
    // « recue_le » est réécrite quand un employé renvoie sa réponse : trier dessus ferait sauter ou doubler des lignes entre deux pages.
    etat.lignes = [ligne(1)]
    await lireReponses(admin, ID)
    expect(etat.tris).toEqual(['id'])
  })
  it('rend les réponses de la plus ancienne à la plus récente, quel que soit l’ordre des identifiants', async () => {
    etat.lignes = [ligne(3, { id: 'r-a' }), ligne(1, { id: 'r-c' }), ligne(2, { id: 'r-b' }), ligne(2, { id: 'r-0' })]
    const r = await lireReponses(admin, ID)
    expect(r.reponses.map((l) => l.id)).toEqual(['r-c', 'r-0', 'r-b', 'r-a'])
  })
  it('retire l’identifiant de navigateur de chaque contenu dès la lecture', async () => {
    etat.lignes = [ligne(1), ligne(2)]
    const r = await lireReponses(admin, ID)
    expect(JSON.stringify(etat.lignes)).toContain('"cid":"cid-1"')
    expect(JSON.stringify(r)).not.toContain('cid')
    expect(Object.keys(r.reponses[0].contenu)).not.toContain('cid')
    expect(r.reponses[0].contenu.fonction).toBe('Technicien 1')
    // @ts-expect-error le type d'une réponse lue n'expose plus `cid`
    expect(r.reponses[0].contenu.cid).toBeUndefined()
  })
  it('lit 2 500 lignes, puis une page vide qui met fin à la lecture', async () => {
    etat.lignes = serie(2500)
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(2500)
    expect(r.erreur).toBe(false)
    expect(r.tronque).toBe(false)
    expect(etat.plages).toEqual([[0, 999], [1000, 1999], [2000, 2999], [2500, 3499]])
  })
  it('lit tout, sans doublon, quand le serveur plafonne plus bas que la taille de page', async () => {
    etat.lignes = serie(250)
    etat.plafondServeur = 100
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(250)
    expect(new Set(r.reponses.map((l) => l.id)).size).toBe(250)
    expect(r).toMatchObject({ erreur: false, tronque: false })
    expect(etat.plages.map(([debut]) => debut)).toEqual([0, 100, 200, 250])
  })
  it('signale une erreur et rend ce qui a été lu jusque-là', async () => {
    etat.lignes = serie(2500)
    etat.echecALaLecture = 2
    const r = await lireReponses(admin, ID)
    expect(r.erreur).toBe(true)
    expect(r.reponses).toHaveLength(1000)
    expect(etat.plages).toHaveLength(2)
  })
  it('écarte une ligne illisible sans lever d’exception, et la compte', async () => {
    etat.lignes = [ligne(1), ligne(2, { contenu: { tasks: 'abîmé' } }), ligne(3, { contenu: null }), ligne(4)]
    const r = await lireReponses(admin, ID)
    expect(r.reponses.map((l) => l.id)).toEqual(['r-1', 'r-4'])
    expect(r.illisibles).toBe(2)
    expect(r.erreur).toBe(false)
  })
  it('s’arrête à 5 000 lignes et le dit', async () => {
    etat.lignes = serie(PLAFOND_REPONSES + 1)
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(PLAFOND_REPONSES)
    expect(r.tronque).toBe(true)
    expect(r.erreur).toBe(false)
    expect(Math.max(...etat.plages.slice(0, -1).map(([, fin]) => fin))).toBe(PLAFOND_REPONSES - 1)
  })
  it('ne parle pas de troncature pour 5 000 lignes exactement', async () => {
    etat.lignes = serie(PLAFOND_REPONSES)
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(PLAFOND_REPONSES)
    expect(r.tronque).toBe(false)
  })
  it('s’arrête aussi à 5 000 lignes quand le serveur plafonne plus bas que la taille de page', async () => {
    etat.lignes = serie(PLAFOND_REPONSES + 1)
    etat.plafondServeur = 700
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(PLAFOND_REPONSES)
    expect(r.tronque).toBe(true)
  })
})
