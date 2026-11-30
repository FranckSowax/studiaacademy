import { describe, expect, it } from 'vitest'
import {
  aUnDoublonDeDate,
  ecartAnimateur,
  filtrerSessions,
  motifNonAttribuable,
  peutAttribuer,
  prenomDe,
  repartirMesSessions,
  type FormateurAttribuable,
  type SessionAttribuable,
} from './attribution-regles'

const session = (over: Partial<SessionAttribuable> = {}): SessionAttribuable => ({
  id: '11111111-1111-4111-8111-111111111111',
  code: 'NXUPU9',
  titre: 'IA pour les managers',
  formation_code: 'F2',
  formation_label: 'IA au travail',
  date_formation: '2026-12-04',
  statut: 'preparation',
  formateur: { email: 'admin@exemple.test', nom: 'Admin Studia' },
  ...over,
})

const formateur = (over: Partial<FormateurAttribuable> = {}): FormateurAttribuable => ({
  id: 'c1',
  nom: 'Awa Ndong',
  email: 'awa@exemple.test',
  ...over,
})

describe('qui peut recevoir une session', () => {
  it('un formateur avec e-mail', () => {
    expect(motifNonAttribuable(formateur())).toBeNull()
  })
  it('pas un formateur sans adresse e-mail', () => {
    expect(motifNonAttribuable(formateur({ email: null }))).toMatch(/adresse e-mail/)
    expect(motifNonAttribuable(formateur({ email: '  ' }))).toMatch(/adresse e-mail/)
  })
})

describe('quand attribuer', () => {
  it('seulement en préparation', () => {
    expect(peutAttribuer('preparation')).toBe(true)
    expect(peutAttribuer('en_cours')).toBe(false)
    expect(peutAttribuer('cloturee')).toBe(false)
  })
})

describe('doublon de date', () => {
  const autres = [
    { live_session_id: 'a', collaborator_id: 'c1', date_formation: '2026-12-04' },
    { live_session_id: 'b', collaborator_id: 'c2', date_formation: '2026-12-04' },
  ]
  it('signale une autre session du même formateur le même jour', () => {
    expect(aUnDoublonDeDate(autres, 'c1', '2026-12-04', 'x')).toBe(true)
  })
  it('ignore la session elle-même, un autre formateur, un autre jour, une date absente', () => {
    expect(aUnDoublonDeDate(autres, 'c1', '2026-12-04', 'a')).toBe(false)
    expect(aUnDoublonDeDate(autres, 'c3', '2026-12-04', 'x')).toBe(false)
    expect(aUnDoublonDeDate(autres, 'c1', '2026-12-05', 'x')).toBe(false)
    expect(aUnDoublonDeDate(autres, 'c1', null, 'x')).toBe(false)
  })
})

describe('écart avec Studia Live', () => {
  it('aucun écart si l’animateur est bien le formateur enregistré', () => {
    expect(ecartAnimateur(session({ formateur: { email: 'Awa@Exemple.test', nom: 'Awa' } }), formateur())).toBe(false)
  })
  it('écart si l’animateur a été changé directement dans Studia Live', () => {
    expect(ecartAnimateur(session(), formateur())).toBe(true)
    expect(ecartAnimateur(session({ formateur: null }), formateur())).toBe(true)
  })
  it('pas d’écart sans attribution enregistrée', () => {
    expect(ecartAnimateur(session(), null)).toBe(false)
  })
})

describe('filtres', () => {
  const sessions = [
    session({ id: 'a', statut: 'preparation', titre: 'IA managers' }),
    session({ id: 'b', statut: 'cloturee', titre: 'Prompting avancé', code: 'ABCDE2', formateur: { email: 'awa@exemple.test', nom: 'Awa' } }),
  ]
  const ids = (r: SessionAttribuable[]) => r.map((s) => s.id)
  it('par état', () => {
    expect(ids(filtrerSessions(sessions, { statut: 'preparation', recherche: '' }))).toEqual(['a'])
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: '' }))).toEqual(['a', 'b'])
  })
  it('recherche sur le titre, le code ou l’animateur, sans casse', () => {
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: 'abcde' }))).toEqual(['b'])
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: 'MANAGERS' }))).toEqual(['a'])
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: 'awa' }))).toEqual(['b'])
  })
})

describe('prénom envoyé à Studia Live', () => {
  it('premier mot du nom, 60 caractères au plus', () => {
    expect(prenomDe('Awa Ndong')).toBe('Awa')
    expect(prenomDe('  ')).toBe('Formateur')
    expect(prenomDe('x'.repeat(80))).toHaveLength(60)
  })
})

describe('répartition des sessions du formateur', () => {
  const ligne = (id: string, date: string | null, statut_live: SessionAttribuable['statut'] = 'preparation') => ({
    live_session_id: id,
    titre: id,
    date_formation: date,
    statut_live,
  })
  const ids = (r: { live_session_id: string }[]) => r.map((s) => s.live_session_id)

  it('à venir : non clôturée et datée d’aujourd’hui ou après, la plus proche d’abord, sans date en dernier', () => {
    const r = repartirMesSessions(
      [ligne('sans', null), ligne('loin', '2026-12-20'), ligne('jour', '2026-12-01'), ligne('proche', '2026-12-05')],
      '2026-12-01',
    )
    expect(ids(r.aVenir)).toEqual(['jour', 'proche', 'loin', 'sans'])
    expect(r.passees).toEqual([])
  })

  it('passées : clôturée ou datée d’avant, la plus récente d’abord, 5 au plus', () => {
    const r = repartirMesSessions(
      [
        ligne('cloturee-future', '2027-01-10', 'cloturee'),
        ligne('hier', '2026-11-30', 'preparation'),
        ligne('a', '2026-01-01', 'cloturee'),
        ligne('b', '2026-02-01', 'cloturee'),
        ligne('c', '2026-03-01', 'cloturee'),
        ligne('d', '2026-04-01', 'cloturee'),
        ligne('sans-date', null, 'cloturee'),
      ],
      '2026-12-01',
    )
    expect(r.aVenir).toEqual([])
    expect(ids(r.passees)).toEqual(['cloturee-future', 'hier', 'd', 'c', 'b'])
  })

  it('conserve les champs de la ligne reçue', () => {
    const r = repartirMesSessions([{ ...ligne('x', '2026-12-02'), code: 'ABC' }], '2026-12-01')
    expect(r.aVenir[0].code).toBe('ABC')
  })
})
