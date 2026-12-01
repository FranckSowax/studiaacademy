import { describe, expect, it } from 'vitest'
import {
  animateurDeSession,
  lireMontant,
  remunerationsDuFormateur,
  sessionsSansRemuneration,
  totauxRemuneration,
  transitionPermise,
  validerDatePaiement,
  validerLigneLibre,
  type LigneRemuneration,
} from './remuneration-regles'

const ligne = (over: Partial<LigneRemuneration> = {}): LigneRemuneration => ({
  id: 'r1',
  liveSessionId: null,
  libelle: 'Atelier IA',
  datePrestation: '2026-11-20',
  montant: 50_000,
  statut: 'a_payer',
  payeLe: null,
  referencePaiement: null,
  createdAt: '2026-11-21T10:00:00Z',
  ...over,
})

describe('montant', () => {
  it('accepte un entier FCFA de 1 à 10 000 000, y compris saisi avec des espaces', () => {
    expect(lireMontant(1)).toEqual({ ok: true, montant: 1 })
    expect(lireMontant('25 000')).toEqual({ ok: true, montant: 25_000 })
    expect(lireMontant(' 10000000 ')).toEqual({ ok: true, montant: 10_000_000 })
  })
  it('refuse zéro, négatif, décimal, trop grand, vide ou non numérique', () => {
    for (const v of [0, -5, 12.5, '12,5', 10_000_001, '', 'abc', null, undefined, Number.NaN]) {
      expect(lireMontant(v).ok).toBe(false)
    }
  })
})

describe('ligne libre', () => {
  it('nettoie le libellé et valide la date et le montant', () => {
    expect(validerLigneLibre({ libelle: '  Présentiel Owendo ', date: '2026-11-02', montant: '40 000' })).toEqual({
      ok: true,
      ligne: { libelle: 'Présentiel Owendo', date: '2026-11-02', montant: 40_000 },
    })
  })
  it('refuse un libellé vide ou trop long', () => {
    expect(validerLigneLibre({ libelle: '   ', date: '2026-11-02', montant: 1 })).toEqual({ ok: false, error: 'Indiquez un libellé.' })
    expect(validerLigneLibre({ libelle: 'x'.repeat(201), date: '2026-11-02', montant: 1 }).ok).toBe(false)
  })
  it('refuse une date absente ou impossible', () => {
    expect(validerLigneLibre({ libelle: 'Prime', date: '', montant: 1 }).ok).toBe(false)
    expect(validerLigneLibre({ libelle: 'Prime', date: '2026-02-30', montant: 1 }).ok).toBe(false)
  })
  it('refuse un montant invalide', () => {
    expect(validerLigneLibre({ libelle: 'Prime', date: '2026-11-02', montant: 0 }).ok).toBe(false)
  })
})

describe('paiement', () => {
  it('date du jour par défaut, référence facultative et bornée', () => {
    expect(validerDatePaiement({ date: '', reference: '' }, '2026-12-01')).toEqual({ ok: true, date: '2026-12-01', reference: null })
    expect(validerDatePaiement({ date: '2026-11-30', reference: ' VIR-12 ' }, '2026-12-01')).toEqual({
      ok: true,
      date: '2026-11-30',
      reference: 'VIR-12',
    })
    expect(validerDatePaiement({ date: '2026-13-01', reference: '' }, '2026-12-01').ok).toBe(false)
    expect(validerDatePaiement({ date: '', reference: 'x'.repeat(101) }, '2026-12-01').ok).toBe(false)
  })
  it('refuse une date dans le futur ; aujourd’hui est accepté', () => {
    expect(validerDatePaiement({ date: '2026-12-02', reference: '' }, '2026-12-01')).toEqual({
      ok: false,
      error: 'La date de paiement ne peut pas être dans le futur.',
    })
    expect(validerDatePaiement({ date: '2026-12-01', reference: '' }, '2026-12-01').ok).toBe(true)
  })
})

describe('transitions', () => {
  it('à payer → payé, payé → à payer, à payer ou payé → annulé', () => {
    expect(transitionPermise('a_payer', 'paye')).toBe(true)
    expect(transitionPermise('paye', 'a_payer')).toBe(true)
    expect(transitionPermise('a_payer', 'annule')).toBe(true)
    expect(transitionPermise('paye', 'annule')).toBe(true)
  })
  it('une ligne annulée ne change plus ; pas de transition vers soi-même', () => {
    expect(transitionPermise('annule', 'a_payer')).toBe(false)
    expect(transitionPermise('annule', 'paye')).toBe(false)
    expect(transitionPermise('a_payer', 'a_payer')).toBe(false)
    expect(transitionPermise('paye', 'paye')).toBe(false)
  })
})

describe('totaux', () => {
  it('à payer, payé cette année (date de paiement), payé au total ; annulées exclues', () => {
    const lignes = [
      ligne({ montant: 10_000 }),
      ligne({ montant: 20_000, statut: 'paye', payeLe: '2026-03-01' }),
      ligne({ montant: 30_000, statut: 'paye', payeLe: '2025-12-31' }),
      ligne({ montant: 99_000, statut: 'annule' }),
      ligne({ montant: 77_000, statut: 'annule', payeLe: '2026-02-01' }),
    ]
    expect(totauxRemuneration(lignes, '2026-12-01')).toEqual({ aPayer: 10_000, payeAnnee: 20_000, payeTotal: 50_000 })
  })
  it('zéro partout sans ligne', () => {
    expect(totauxRemuneration([], '2026-12-01')).toEqual({ aPayer: 0, payeAnnee: 0, payeTotal: 0 })
  })
})

describe('liste du formateur', () => {
  it('sans les lignes annulées, les plus récentes d’abord', () => {
    const lignes = [
      ligne({ id: 'a', datePrestation: '2026-10-01' }),
      ligne({ id: 'b', datePrestation: '2026-11-15', statut: 'annule' }),
      ligne({ id: 'c', datePrestation: '2026-11-10', statut: 'paye', payeLe: '2026-11-12' }),
      ligne({ id: 'd', datePrestation: null, createdAt: '2026-11-30T08:00:00Z' }),
    ]
    expect(remunerationsDuFormateur(lignes).map((l) => l.id)).toEqual(['c', 'a', 'd'])
  })
})

describe('animateur d’une session', () => {
  const fiches = [
    { id: 'c1', email: 'awa@exemple.test' },
    { id: 'c2', email: 'paul@exemple.test' },
    { id: 'c3', email: null },
  ]
  it('celui dont l’adresse est celle enregistrée par Studia Live, sans tenir compte de la casse', () => {
    expect(animateurDeSession({ emailAnimateur: ' AWA@Exemple.test', attribueA: 'c2' }, fiches)).toBe('c1')
  })
  it('à défaut, la fiche de l’attribution', () => {
    expect(animateurDeSession({ emailAnimateur: null, attribueA: 'c2' }, fiches)).toBe('c2')
    expect(animateurDeSession({ emailAnimateur: 'inconnu@exemple.test', attribueA: 'c2' }, fiches)).toBe('c2')
  })
  it('personne sans l’un ni l’autre', () => {
    expect(animateurDeSession({ emailAnimateur: null, attribueA: null }, fiches)).toBeNull()
    expect(animateurDeSession({ emailAnimateur: 'inconnu@exemple.test', attribueA: null }, fiches)).toBeNull()
  })
})

describe('sessions sans rémunération', () => {
  const fiches = [
    { id: 'c1', email: 'awa@exemple.test' },
    { id: 'c2', email: 'paul@exemple.test' },
  ]
  const sessions = [
    { id: 's1', titre: 'IA 1', date: '2026-11-20', emailAnimateur: 'awa@exemple.test', attribueA: null },
    { id: 's2', titre: 'IA 2', date: '2026-11-21', emailAnimateur: 'awa@exemple.test', attribueA: null },
    { id: 's3', titre: 'IA 3', date: '2026-11-22', emailAnimateur: null, attribueA: 'c1' },
    { id: 's4', titre: 'IA 4', date: '2026-11-23', emailAnimateur: 'paul@exemple.test', attribueA: 'c1' },
  ]
  it('les sessions animées par la fiche qui n’ont pas de ligne active', () => {
    const resultat = sessionsSansRemuneration(sessions, new Set(['s2']), 'c1', fiches)
    expect(resultat.map((s) => s.id)).toEqual(['s1', 's3'])
  })
})
