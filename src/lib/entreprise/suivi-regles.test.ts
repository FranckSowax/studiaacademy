import { describe, expect, it } from 'vitest'
import {
  conseilPour, echeanceCourante, etatEcheances, lirePointInput, lireTacheInput, progres, rappelAtelier, resumerSuivi, type PointSuivi, type TacheSuivie,
} from './suivi-regles'

const point = (jours: 30 | 90, minutes: number, usage_ia: PointSuivi['usage_ia'] = 'souvent'): PointSuivi => ({ echeance_jours: jours, minutes, usage_ia, blocage: null })
const tache = (user_id: string, avant: number, points: PointSuivi[], frequence: TacheSuivie['frequence'] = 'semaine'): TacheSuivie => ({
  id: `${user_id}-${avant}`, user_id, rang: 1, intitule: 'Compte rendu', frequence, minutes_avant: avant, points,
})

describe('échéances', () => {
  const le = (jour: string) => etatEcheances('2026-11-20', Date.parse(`${jour}T09:00:00Z`))
  it('ouvre le point à 1 mois le 20 décembre, celui à 3 mois le 18 février', () => {
    expect(le('2026-12-28').map((e) => [e.jours, e.ouvreLe, e.ouverte])).toEqual([[30, '2026-12-20', true], [90, '2027-02-18', false]])
  })
  it('ne propose qu’un point à la fois : la dernière échéance ouverte', () => {
    expect(echeanceCourante(le('2026-12-19'))).toBeNull()
    expect(echeanceCourante(le('2026-12-20'))?.jours).toBe(30)
    expect(echeanceCourante(le('2027-02-18'))?.jours).toBe(90)
  })
  it('n’invente rien sans date de formation', () => {
    expect(etatEcheances(null, 0)).toEqual([])
  })
})

describe('saisies', () => {
  it('accepte une tâche complète et refuse les valeurs absurdes', () => {
    expect(lireTacheInput({ intitule: '  Compte rendu ', frequence: 'semaine', minutes_avant: '60' })).toEqual({
      ok: true, valeurs: { intitule: 'Compte rendu', frequence: 'semaine', minutes_avant: 60 },
    })
    for (const s of [{ intitule: 'ab', frequence: 'jour', minutes_avant: 5 }, { intitule: 'abc', frequence: 'x', minutes_avant: 5 }, { intitule: 'abc', frequence: 'jour', minutes_avant: 0 }, null]) {
      expect(lireTacheInput(s).ok).toBe(false)
    }
  })
  it('lit un point et vide un blocage blanc', () => {
    expect(lirePointInput({ minutes: 20, usage_ia: 'parfois', blocage: '  ' })).toEqual({ ok: true, valeurs: { minutes: 20, usage_ia: 'parfois', blocage: null } })
    expect(lirePointInput({ minutes: '1,5', usage_ia: 'parfois' }).ok).toBe(false)
    expect(lirePointInput({ minutes: 20 }).ok).toBe(false)
  })
})

describe('progrès', () => {
  it('compare avant et après, pondéré par la fréquence', () => {
    expect(progres([tache('a', 60, [point(30, 15)])], 30)).toEqual({ gainPct: 75, heuresGagneesParAn: 35 })
    expect(progres([tache('a', 60, [point(30, 90)])], 30)?.gainPct).toBe(-50)
    expect(progres([tache('a', 60, [point(30, 15)])], 90)).toBeNull()
  })
  it('adapte le conseil au résultat', () => {
    const t = tache('a', 60, [])
    expect(new Set([conseilPour(t, point(30, 60, 'jamais')), conseilPour(t, point(30, 60)), conseilPour(t, point(30, 10, 'parfois')), conseilPour(t, point(30, 10))]).size).toBe(4)
  })
  it('résume sans compter deux fois une personne', () => {
    const r = resumerSuivi([tache('a', 60, [point(30, 20)]), tache('a', 40, [point(30, 10, 'jamais')]), tache('b', 30, [])])
    expect(r).toMatchObject({ personnes: 2, taches: 3 })
    expect(r.echeances[0]).toMatchObject({ jours: 30, personnes: 1, mediane_avant: 50, mediane_apres: 15, usages: { jamais: 1, parfois: 0, souvent: 1 } })
    expect(r.echeances[1]).toMatchObject({ personnes: 0, mediane_avant: null, progres: null })
  })
})

describe('rappelAtelier', () => {
  const donnees = {
    participants: [
      { id: '1', email: 'autre@x.ga', academy_user_id: 'u2', reponses: [{ type: 'ouverte', titre: 'Quelle tâche ?', texte: 'Secret' }] },
      { id: '2', email: 'Awa@x.ga', academy_user_id: null, reponses: [{ type: 'ouverte', titre: 'Quelle tâche allez-vous refaire ?', texte: ' Rapport ' }, { type: 'exercice', titre: 'Exercice 1', texte: 'Avant 20 min, après 4 min' }] },
    ],
  } as never
  it('ne reprend que les réponses de la personne', () => {
    expect(rappelAtelier(donnees, { id: 'u1', email: 'awa@x.ga' })).toEqual({ engagement: 'Rapport', mesures: [{ titre: 'Exercice 1', texte: 'Avant 20 min, après 4 min' }] })
    expect(rappelAtelier(donnees, { id: 'u9', email: null })).toEqual({ engagement: null, mesures: [] })
  })
})
