import { describe, expect, it } from 'vitest'
import {
  calculerIndicateurs,
  echapperMotifIlike,
  estAnimeePar,
  moyennePonderee,
  participantsPublics,
  regrouperParticipants,
  versSessionAnimee,
  type SessionAnimee,
} from './sessions-regles'

const animee = (over: Partial<SessionAnimee> = {}): SessionAnimee => ({
  id: 's1',
  code: 'NXUPU9',
  titre: 'IA pour les managers',
  formation: 'IA au travail',
  date: '2026-11-20',
  participants: 10,
  reussite: 70,
  participation: 80,
  satisfaction: 4,
  indice: 72,
  ...over,
})

describe('appartenance d’une session clôturée', () => {
  it('à celui qui l’a animée, sans tenir compte de la casse ni des espaces', () => {
    expect(estAnimeePar(' Awa@Exemple.test ', 'awa@exemple.test')).toBe(true)
  })
  it('pas à un autre, ni sans adresse de part ou d’autre', () => {
    expect(estAnimeePar('autre@exemple.test', 'awa@exemple.test')).toBe(false)
    expect(estAnimeePar(null, 'awa@exemple.test')).toBe(false)
    expect(estAnimeePar('awa@exemple.test', null)).toBe(false)
    expect(estAnimeePar('', '')).toBe(false)
  })
})

describe('lecture d’une ligne de suivi', () => {
  it('reprend le résumé de Studia Live', () => {
    expect(
      versSessionAnimee({
        live_session_id: 's1',
        code: 'NXUPU9',
        titre: 'IA pour les managers',
        formation_label: 'IA au travail',
        date_formation: '2026-11-20',
        resume: { nb_participants: 10, reussite_moy: 70, participation_moy: 80, satisfaction: 4, indice: 72 },
      }),
    ).toEqual(animee())
  })
  it('valeurs absentes ou non numériques : null', () => {
    const s = versSessionAnimee({
      live_session_id: 's2',
      code: 'X',
      titre: 'T',
      formation_label: null,
      date_formation: null,
      resume: { reussite_moy: 'abc' as unknown as number },
    })
    expect(s).toMatchObject({ participants: null, reussite: null, satisfaction: null, formation: null, date: null })
  })
})

describe('moyenne pondérée', () => {
  it('pondère par le nombre de participants', () => {
    expect(moyennePonderee([{ valeur: 100, poids: 30 }, { valeur: 40, poids: 10 }])).toBe(85)
  })
  it('ignore les valeurs manquantes ; sans poids, chaque session compte pour un', () => {
    expect(moyennePonderee([{ valeur: 80, poids: null }, { valeur: null, poids: 50 }, { valeur: 60, poids: null }])).toBe(70)
  })
  it('aucune donnée : null, jamais 0', () => {
    expect(moyennePonderee([])).toBeNull()
    expect(moyennePonderee([{ valeur: null, poids: 10 }])).toBeNull()
  })
})

describe('indicateurs', () => {
  it('compte, somme et moyennes pondérées', () => {
    const i = calculerIndicateurs(2, [
      animee({ participants: 30, reussite: 100, participation: 90, satisfaction: 5 }),
      animee({ id: 's2', participants: 10, reussite: 40, participation: 50, satisfaction: 3 }),
    ])
    expect(i).toEqual({ aVenir: 2, animees: 2, participants: 40, reussite: 85, participation: 80, satisfaction: 4.5 })
  })
  it('sans session : zéros pour les comptes, null pour les moyennes', () => {
    expect(calculerIndicateurs(0, [])).toEqual({
      aVenir: 0,
      animees: 0,
      participants: 0,
      reussite: null,
      participation: null,
      satisfaction: null,
    })
  })
})

describe('participants', () => {
  const sessions = [
    {
      titre: 'Session A',
      date: '2026-11-01',
      participants: [
        { prenom: 'Awa', email: 'awa@exemple.test', reussite: 60, participation: 80, rang: 2 },
        { prenom: 'Paul', email: null, reussite: 40, participation: 50, rang: 3 },
      ],
    },
    {
      titre: 'Session B',
      date: '2026-11-20',
      participants: [
        { prenom: 'Awa N.', email: 'AWA@exemple.test', reussite: 80, participation: 90, rang: 1 },
        { prenom: 'Paul', email: null, reussite: null, participation: null, rang: null },
      ],
    },
  ]

  it('regroupe une même personne par son adresse, sans la rendre', () => {
    const r = regrouperParticipants(sessions)
    const awa = r.find((p) => p.prenom === 'Awa N.')
    expect(awa).toMatchObject({ sessions: 2, reussite: 70, derniere: { titre: 'Session B', date: '2026-11-20' } })
    expect(JSON.stringify(r)).not.toMatch(/@/)
  })
  it('sans adresse, chaque participation compte pour une personne', () => {
    expect(regrouperParticipants(sessions).filter((p) => p.prenom === 'Paul')).toHaveLength(2)
  })
  it('trie par dernière session, la plus récente d’abord', () => {
    expect(regrouperParticipants(sessions)[0].derniere.date).toBe('2026-11-20')
  })
  it('liste d’une session : sans adresse, triée par rang', () => {
    const p = participantsPublics(sessions[0].participants)
    expect(p).toEqual([
      { prenom: 'Awa', reussite: 60, participation: 80, rang: 2 },
      { prenom: 'Paul', reussite: 40, participation: 50, rang: 3 },
    ])
    expect(JSON.stringify(p)).not.toMatch(/@|email/)
  })
})

describe('echapperMotifIlike', () => {
  it('neutralise %, _ et \\ pour une égalité insensible à la casse', () => {
    expect(echapperMotifIlike('a_b%c\\d@x.test')).toBe('a\\_b\\%c\\\\d@x.test')
    expect(echapperMotifIlike('awa@exemple.test')).toBe('awa@exemple.test')
  })
})
