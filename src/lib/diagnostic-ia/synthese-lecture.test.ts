import { beforeEach, describe, expect, it } from 'vitest'
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import { lireSyntheseDirection, lireTableauStudia, resumerReponses } from './synthese-lecture'

/**
 * Ce que les pages reçoivent : la page du gérant n'obtient que des agrégats, quoi que
 * contiennent les réponses en base. Chaque texte libre et chaque cid porte une sentinelle.
 */

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const FICHE: Fiche = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE: Catalogue = {
  accroche: 'Où part votre temps à la brasserie ?', exemples_fonction: [], interets_libelles: {},
  taches: [{ id: 'emails', label: 'Traiter les e-mails', d: ['*'], kw: ['mail', 'message', 'courrier'], pistes: [] }],
}

const ligne = (n: number, valeurs: Record<string, unknown> = {}) => ({
  id: `r-${n}`, departement_id: n === 4 ? 'autre' : 'maint', departement_libre: n === 4 ? 'sentinelle-dept-4' : null,
  contenu: {
    v: 1, cid: `CIDSECRET-${n}`, dept: n === 4 ? 'autre' : 'maint', deptLibre: n === 4 ? 'SENTINELLE-DEPT-4' : '', famille: null,
    fonction: `SENTINELLE-FONCTION-${n}`, level: 1,
    tasks: [
      { id: 'emails', label: 'Traiter les e-mails', freq: 'jour', dur: 'd22', source: [], pain: ['rediger'], format: null, audience: [], wish: [], ideal: `SENTINELLE-IDEAL-${n}`, custom: false, hours: 84, potential: 50 },
      { id: 'custom', label: `SENTINELLE-TACHE-${n}`, freq: 'semaine', dur: 'd45', source: [], pain: [], format: null, audience: [], wish: [], ideal: '', custom: true, hours: 35, potential: 30 },
    ],
    interests: ['reunions'], formatPref: [], brakes: [], question: `SENTINELLE-QUESTION-${n}`, totalHours: 119,
  },
  total_heures: 119, incoherente: false, envois: n, recue_le: `2026-12-0${n}T08:15:30.000Z`, ...valeurs,
})

const etat = { lignes: [] as Record<string, unknown>[], echec: false, lectures: 0 }
const admin = {
  from() {
    const requete = {
      select: () => requete,
      eq: () => requete,
      order: () => requete,
      range: async (debut: number, fin: number) => {
        etat.lectures++
        return etat.echec ? { data: null, error: { code: 'XX000' } } : { data: etat.lignes.slice(debut, fin + 1), error: null }
      },
    }
    return requete
  },
} as never

const diagnostic = (config: unknown = CATALOGUE, fiche: unknown = FICHE, statut = 'clos') => ({
  id: ID, statut, fiche: fiche as Fiche, config: config as Catalogue | null,
})

beforeEach(() => {
  etat.lignes = [ligne(1), ligne(2), ligne(3), ligne(4)]
  etat.echec = false
  etat.lectures = 0
})

describe('lireSyntheseDirection', () => {
  it('ne rend que des agrégats : aucune sentinelle, aucun identifiant de navigateur', async () => {
    const r = await lireSyntheseDirection(admin, diagnostic())
    expect(r.indisponible).toBe(false)
    expect(r.synthese).toMatchObject({ repondants: 4, heuresParAn: 476 })
    expect(Object.keys(r).sort()).toEqual(['indisponible', 'synthese'])
    const json = JSON.stringify(r)
    expect(json).not.toMatch(/sentinelle/i)
    expect(json).not.toContain('CIDSECRET')
    expect(json).not.toContain('"cid"')
    expect(json).not.toContain('"contenu"')
  })

  it('questionnaire publié : aucun accès à la table des réponses, aucune synthèse', async () => {
    // Deux synthèses lues à quelques réponses d'écart donneraient, par différence, la réponse arrivée entre-temps.
    expect(await lireSyntheseDirection(admin, diagnostic(CATALOGUE, FICHE, 'publie'))).toEqual({ synthese: null, indisponible: false })
    expect(etat.lectures).toBe(0)
  })

  it('ne lit les réponses que pour un questionnaire clos', async () => {
    for (const statut of ['demande', 'generation', 'a_valider', 'refuse', 'inconnu']) {
      expect(await lireSyntheseDirection(admin, diagnostic(CATALOGUE, FICHE, statut))).toEqual({ synthese: null, indisponible: false })
    }
    expect(etat.lectures).toBe(0)
    expect((await lireSyntheseDirection(admin, diagnostic())).synthese).not.toBeNull()
    expect(etat.lectures).toBeGreaterThan(0)
  })

  it('rend null sous 3 réponses cohérentes, sans se dire indisponible', async () => {
    etat.lignes = [ligne(1), ligne(2), ligne(3, { incoherente: true })]
    expect(await lireSyntheseDirection(admin, diagnostic())).toEqual({ synthese: null, indisponible: false })
  })

  it('se dit indisponible si la lecture échoue : pas de synthèse sur des réponses partielles', async () => {
    etat.echec = true
    expect(await lireSyntheseDirection(admin, diagnostic())).toEqual({ synthese: null, indisponible: true })
  })

  it('se dit indisponible dès qu’une réponse est illisible : ni synthèse partielle, ni faux « pas assez de réponses »', async () => {
    etat.lignes = [ligne(1), ligne(2), ligne(3), ligne(4), ligne(5, { contenu: null })]
    expect(await lireSyntheseDirection(admin, diagnostic())).toEqual({ synthese: null, indisponible: true })
    etat.lignes = [ligne(1), ligne(2), ligne(3, { contenu: { tasks: 'abîmé' } })]
    expect(await lireSyntheseDirection(admin, diagnostic())).toEqual({ synthese: null, indisponible: true })
  })

  it('se dit indisponible, sans lire les réponses, si le catalogue ou la fiche est illisible', async () => {
    expect(await lireSyntheseDirection(admin, diagnostic(null))).toEqual({ synthese: null, indisponible: true })
    expect(await lireSyntheseDirection(admin, diagnostic({ taches: [] }))).toEqual({ synthese: null, indisponible: true })
    expect(await lireSyntheseDirection(admin, diagnostic(CATALOGUE, { nom: 3 }))).toEqual({ synthese: null, indisponible: true })
    expect(etat.lectures).toBe(0)
  })
})

describe('lireTableauStudia', () => {
  it('rend la synthèse complète et les réponses résumées, sans identifiant de navigateur', async () => {
    const r = await lireTableauStudia(admin, diagnostic())
    expect(r).toMatchObject({ erreur: false, tronque: false, illisibles: 0 })
    expect(r?.synthese.repondants).toBe(4)
    expect(r?.synthese.questions).toHaveLength(4)
    expect(r?.reponses).toHaveLength(4)
    const json = JSON.stringify(r)
    expect(json).toContain('SENTINELLE-FONCTION-1')
    expect(json).not.toContain('CIDSECRET')
    expect(json).not.toContain('"cid"')
  })

  it('compte les réponses illisibles écartées, la synthèse portant sur les autres', async () => {
    etat.lignes = [ligne(1), ligne(2), ligne(3, { contenu: null }), ligne(4, { contenu: { tasks: 'abîmé' } })]
    const r = await lireTableauStudia(admin, diagnostic())
    expect(r).toMatchObject({ erreur: false, illisibles: 2 })
    expect(r?.synthese.repondants).toBe(2)
    expect(r?.reponses).toHaveLength(2)
  })

  it('signale une lecture en échec avec ce qui a été lu', async () => {
    etat.echec = true
    const r = await lireTableauStudia(admin, diagnostic())
    expect(r).toMatchObject({ erreur: true, reponses: [] })
    expect(r?.synthese.repondants).toBe(0)
  })

  it('rend null si le catalogue est illisible', async () => {
    expect(await lireTableauStudia(admin, diagnostic(null))).toBeNull()
  })
})

describe('resumerReponses', () => {
  it('résume chaque réponse pour le tableau admin, à l’heure de Libreville', () => {
    const [premiere, , , autre] = resumerReponses(etat.lignes as never, FICHE)
    expect(premiere).toEqual({
      id: 'r-1', recueLe: '01/12/2026 09:15', departement: 'Maintenance', fonction: 'SENTINELLE-FONCTION-1', heures: 119,
      taches: ['Traiter les e-mails', 'SENTINELLE-TACHE-1'], incoherente: false, envois: 1,
    })
    expect(autre.departement).toBe('Autre : SENTINELLE-DEPT-4')
  })

  it('n’expose que les champs affichés', () => {
    for (const r of resumerReponses(etat.lignes as never, FICHE)) {
      expect(Object.keys(r).sort()).toEqual(['departement', 'envois', 'fonction', 'heures', 'id', 'incoherente', 'recueLe', 'taches'])
    }
  })

  it('garde la date brute si elle est illisible', () => {
    expect(resumerReponses([ligne(1, { recue_le: 'hier' })] as never, FICHE)[0].recueLe).toBe('hier')
  })
})
