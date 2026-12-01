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
  tris: [] as string[],
  colonnes: '',
}

const admin = {
  from(table: string) {
    expect(table).toBe('company_diagnostic_responses')
    const requete = {
      select: (colonnes: string) => ((etat.colonnes = colonnes), requete),
      eq: (c: string, v: unknown) => (etat.filtres.push([c, v]), requete),
      order: (c: string) => (etat.tris.push(c), requete),
      range: async (debut: number, fin: number) => {
        etat.plages.push([debut, fin])
        if (etat.plages.length === etat.echecALaLecture) return { data: null, error: { code: 'XX000' } }
        return { data: etat.lignes.slice(debut, fin + 1), error: null }
      },
    }
    return requete
  },
} as never

beforeEach(() => {
  etat.lignes = []
  etat.plages = []
  etat.echecALaLecture = 0
  etat.filtres = []
  etat.tris = []
  etat.colonnes = ''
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
  it('lit les réponses du diagnostic demandé, triées, sans la colonne cid', async () => {
    etat.lignes = [ligne(1), ligne(2)]
    const r = await lireReponses(admin, ID)
    expect(r).toEqual({ reponses: etat.lignes, erreur: false, tronque: false })
    expect(etat.filtres).toEqual([['diagnostic_id', ID]])
    expect(etat.tris[0]).toBe('recue_le')
    expect(etat.colonnes.split(',').map((c) => c.trim())).not.toContain('cid')
    expect(etat.plages).toEqual([[0, TAILLE_PAGE - 1]])
  })
  it('lit 2 500 lignes en 3 lectures', async () => {
    etat.lignes = Array.from({ length: 2500 }, (_, n) => ligne(n))
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(2500)
    expect(r.erreur).toBe(false)
    expect(r.tronque).toBe(false)
    expect(etat.plages).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
  })
  it('signale une erreur et rend ce qui a été lu jusque-là', async () => {
    etat.lignes = Array.from({ length: 2500 }, (_, n) => ligne(n))
    etat.echecALaLecture = 2
    const r = await lireReponses(admin, ID)
    expect(r.erreur).toBe(true)
    expect(r.reponses).toHaveLength(1000)
    expect(etat.plages).toHaveLength(2)
  })
  it('ignore une ligne illisible sans lever d’exception', async () => {
    etat.lignes = [ligne(1), ligne(2, { contenu: { tasks: 'abîmé' } }), ligne(3, { contenu: null }), ligne(4)]
    const r = await lireReponses(admin, ID)
    expect(r.reponses.map((l) => l.id)).toEqual(['r-1', 'r-4'])
    expect(r.erreur).toBe(false)
  })
  it('s’arrête à 5 000 lignes et le dit', async () => {
    etat.lignes = Array.from({ length: PLAFOND_REPONSES + 1 }, (_, n) => ligne(n))
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(PLAFOND_REPONSES)
    expect(r.tronque).toBe(true)
    expect(r.erreur).toBe(false)
  })
  it('ne parle pas de troncature pour 5 000 lignes exactement', async () => {
    etat.lignes = Array.from({ length: PLAFOND_REPONSES }, (_, n) => ligne(n))
    const r = await lireReponses(admin, ID)
    expect(r.reponses).toHaveLength(PLAFOND_REPONSES)
    expect(r.tronque).toBe(false)
  })
})
