import { describe, expect, it } from 'vitest'
import { activiteParJour, filActivite, parDomaine, prochaineEtape, resumer, serieDeJours, suivre, type InscriptionBrute } from './parcours-regles'

const brute = (b: Partial<InscriptionBrute>): InscriptionBrute => ({
  formation_id: 'f1', slug: 'f1', titre: 'Formation', categorie: 'Bureautique', cover: null, objectifs: ['A', 'B'],
  marqueeTerminee: false, inscritLe: '2026-11-01T10:00:00Z', termineeLe: null, leconsFaites: 0, leconsTotal: 4,
  meilleurQuiz: null, pointsQuiz: 0, live: null, surLive: false, ...b,
})

describe('suivre', () => {
  it('lecteur Academy : avancement par leçons, points par leçon, prime et quiz à la fin', () => {
    expect(suivre(brute({}))).toMatchObject({ avancement: 0, etat: 'a_demarrer', points: 0 })
    expect(suivre(brute({ leconsFaites: 1 }))).toMatchObject({ avancement: 25, etat: 'en_cours', points: 100 })
    expect(suivre(brute({ leconsFaites: 4, pointsQuiz: 80 }))).toMatchObject({ avancement: 100, etat: 'terminee', points: 980 })
  })

  it('Studia Live : avancement par exercices et points de Studia Live, sans leçons Academy', () => {
    const live = { points: 320, niveau: 'Agile', reussis: 46, total: 92, majLe: '2026-11-20T08:00:00Z' }
    expect(suivre(brute({ surLive: true, leconsTotal: 0, live }))).toMatchObject({ avancement: 50, etat: 'en_cours', points: 320 })
    expect(suivre(brute({ surLive: true, live: { ...live, reussis: 92 } })).etat).toBe('terminee')
    expect(suivre(brute({ surLive: true, live: null }))).toMatchObject({ avancement: 0, etat: 'a_demarrer', points: 0 })
  })

  it('sans leçon ni exercice, ne divise pas par zéro ; une inscription marquée terminée l’est', () => {
    expect(suivre(brute({ leconsTotal: 0 })).avancement).toBe(0)
    expect(suivre(brute({ leconsTotal: 0, marqueeTerminee: true })).etat).toBe('terminee')
  })
})

describe('resumer et parDomaine', () => {
  const formations = [
    suivre(brute({ formation_id: 'a', leconsFaites: 4 })),
    suivre(brute({ formation_id: 'b', leconsFaites: 2, objectifs: ['C', ' ', 'D', 'E'] })),
    suivre(brute({ formation_id: 'c', categorie: null, objectifs: ['F'] })),
    suivre(brute({ formation_id: 'd', categorie: 'IA', objectifs: [] })),
  ]

  it('compte les formations et les compétences (objectifs non vides)', () => {
    expect(resumer(formations)).toEqual({
      total: 4, enCours: 1, aDemarrer: 2, terminees: 1, progressionMoyenne: 38, competencesAcquises: 2,
      competencesEnCours: 3, points: 1100,
    })
    expect(resumer([])).toMatchObject({ total: 0, progressionMoyenne: 0, competencesAcquises: 0 })
  })

  it('regroupe par catégorie, ignore les formations sans objectif', () => {
    expect(parDomaine(formations)).toEqual([
      { domaine: 'Bureautique', acquises: 2, total: 5, taux: 40 },
      { domaine: 'Autres', acquises: 0, total: 1, taux: 0 },
    ])
  })
})

describe('filActivite', () => {
  it('trie du plus récent au plus ancien et ignore les faits sans date', () => {
    const fil = filActivite({
      formations: [
        suivre(brute({ formation_id: 'a', titre: 'Excel', leconsFaites: 4, termineeLe: '2026-11-25T09:00:00Z' })),
        suivre(brute({ formation_id: 'b', titre: 'Clavier Express', surLive: true, inscritLe: null, live: { points: 10, niveau: 'x', reussis: 1, total: 92, majLe: '2026-11-27T09:00:00Z' } })),
      ],
      demandes: [{ formation_id: 'c', titre: 'IA', slug: 'ia', demandeLe: '2026-11-28T09:00:00Z' }, { formation_id: 'd', titre: 'X', slug: 'x', demandeLe: null }],
      sessions: [{ id: 's', titre: 'Atelier', formation: null, bilan: null, date: '2026-11-26', score: 1, rang: 1, participants: 12 }, { id: 't', titre: 'Sans date', formation: null, bilan: null, date: null, score: 0, rang: null, participants: null }],
      quiz: [{ formation_id: 'a', pourcentage: 80, date: '2026-11-24T09:00:00Z' }, { formation_id: 'inconnue', pourcentage: 10, date: '2026-11-29T09:00:00Z' }],
    })
    expect(fil.map((e) => e.type)).toEqual(['demande', 'progression', 'session', 'terminee', 'quiz', 'inscription'])
    expect(fil[1].detail).toBe('« Clavier Express » : 1 exercice réussi sur 92.')
    expect(fil[2].detail).toBe('« Atelier » : 1 point, 1er sur 12.')
  })
})

describe('serieDeJours', () => {
  const le = new Date('2026-11-29T12:00:00Z')
  it('compte les jours consécutifs, en tolérant un jour sans activité aujourd’hui', () => {
    expect(serieDeJours(['2026-11-29T08:00:00Z', '2026-11-28T08:00:00Z', '2026-11-26T08:00:00Z'], le)).toBe(2)
    expect(serieDeJours(['2026-11-28T08:00:00Z', '2026-11-27T23:00:00Z'], le)).toBe(2)
    expect(serieDeJours(['2026-11-20T08:00:00Z'], le)).toBe(0)
    expect(serieDeJours([], le)).toBe(0)
  })
})

describe('activiteParJour', () => {
  it('compte les actions par jour, jours vides compris, du plus ancien au plus récent', () => {
    const jours = activiteParJour(
      ['2026-11-29T08:00:00Z', '2026-11-29T21:00:00Z', '2026-11-27', '2026-11-01T08:00:00Z'],
      3,
      new Date('2026-11-29T12:00:00Z'),
    )
    expect(jours).toEqual([
      { jour: '2026-11-27', actions: 1 },
      { jour: '2026-11-28', actions: 0 },
      { jour: '2026-11-29', actions: 2 },
    ])
  })
})

describe('prochaineEtape', () => {
  it('prend la formation en cours la plus avancée, sinon la première à démarrer, sinon rien', () => {
    const a = suivre(brute({ formation_id: 'a' }))
    const b = suivre(brute({ formation_id: 'b', leconsFaites: 1 }))
    const c = suivre(brute({ formation_id: 'c', leconsFaites: 3 }))
    const d = suivre(brute({ formation_id: 'd', leconsFaites: 4 }))
    expect(prochaineEtape([a, b, c, d])?.formation_id).toBe('c')
    expect(prochaineEtape([d, a])?.formation_id).toBe('a')
    expect(prochaineEtape([d])).toBeNull()
  })
})
