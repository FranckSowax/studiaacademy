import { describe, expect, it } from 'vitest'
import {
  actionsPermises,
  calculerTotaux,
  filtrerPaiements,
  statutAffiche,
  trierPaiements,
  type LignePaiementAdmin,
} from './paiements-regles'

const ligne = (over: Partial<LignePaiementAdmin> = {}): LignePaiementAdmin => ({
  origine: 'inscription',
  id: 'p1',
  type: 'formation',
  personne: 'Jean Client',
  email: 'jean@example.com',
  userId: 'u-1',
  telephone: '+24177123456',
  objet: 'Formation Excel',
  montant: 25_000,
  montantPaye: null,
  methode: null,
  statut: 'en_attente',
  reference: 'STUD_1764410000000_A1B2C3D4E5F6',
  transaction: null,
  creeLe: '2026-11-29T10:00:00.000Z',
  confirmeLe: null,
  notes: null,
  reponse: null,
  ...over,
})

describe('statut affiché', () => {
  it('distingue payé et à régulariser', () => {
    expect(statutAffiche('paye', false)).toBe('paye')
    expect(statutAffiche('paye', true)).toBe('a_regulariser')
  })
  it('reprend les autres statuts tels quels', () => {
    expect(statutAffiche('en_attente', false)).toBe('en_attente')
    expect(statutAffiche('echec', true)).toBe('echec')
    expect(statutAffiche('rembourse', false)).toBe('rembourse')
  })
})

describe('actions permises', () => {
  it('en attente ou en échec : revérifier seulement', () => {
    expect(actionsPermises('en_attente')).toEqual(['reverifier'])
    expect(actionsPermises('echec')).toEqual(['reverifier'])
  })
  it('à régulariser : régulariser, classer, rembourser', () => {
    expect(actionsPermises('a_regulariser')).toEqual(['regulariser', 'classer', 'rembourser'])
  })
  it('payé : rembourser ; remboursé : plus rien', () => {
    expect(actionsPermises('paye')).toEqual(['rembourser'])
    expect(actionsPermises('rembourse')).toEqual([])
  })
})

describe('totaux', () => {
  it('encaissé = montants payés des lignes payées ou à régulariser', () => {
    const totaux = calculerTotaux([
      ligne({ statut: 'paye', montantPaye: 25_000 }),
      ligne({ statut: 'a_regulariser', montantPaye: 100 }),
      ligne({ statut: 'rembourse', montantPaye: 5_000 }),
      ligne({ statut: 'en_attente' }),
      ligne({ statut: 'echec' }),
      ligne({ statut: 'echec' }),
    ])
    expect(totaux).toEqual({ encaisse: 25_100, enAttente: 1, aRegulariser: 1, echecs: 2 })
  })
  it('un dossier à régulariser antérieur à la période est compté, mais pas dans « encaissé »', () => {
    const totaux = calculerTotaux(
      [
        ligne({ statut: 'a_regulariser', montantPaye: 9_000, creeLe: '2026-09-01T00:00:00.000Z' }),
        ligne({ statut: 'paye', montantPaye: 25_000, creeLe: '2026-11-20T00:00:00.000Z' }),
      ],
      '2026-11-01T00:00:00.000Z',
    )
    expect(totaux).toMatchObject({ encaisse: 25_000, aRegulariser: 1 })
  })
  it('un paiement confirmé sans montant payé compte pour son montant facturé', () => {
    expect(calculerTotaux([ligne({ statut: 'paye', montantPaye: null })]).encaisse).toBe(25_000)
  })
})

describe('filtres', () => {
  const lignes = [
    ligne({ id: 'a', statut: 'paye', type: 'formation' }),
    ligne({ id: 'b', statut: 'echec', type: 'evenement', personne: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24166000000' }),
    ligne({ id: 'c', statut: 'a_regulariser', type: 'fia', reference: 'STUD_1764410000001_FFFFFFFFFFFF' }),
  ]
  const ids = (r: LignePaiementAdmin[]) => r.map((l) => l.id)

  it('par e-mail', () => {
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: 'AWA@exemple' }))).toEqual(['b'])
  })

  it('par statut et par type', () => {
    expect(ids(filtrerPaiements(lignes, { statut: 'echec', type: 'tous', recherche: '' }))).toEqual(['b'])
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'fia', recherche: '' }))).toEqual(['c'])
  })
  it('recherche sur le nom, le téléphone ou la référence, sans tenir compte de la casse ni des espaces', () => {
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: 'awa' }))).toEqual(['b'])
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: '66 00 00' }))).toEqual(['b'])
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: 'ffff' }))).toEqual(['c'])
  })
})

describe('tri', () => {
  it('à régulariser d’abord, puis du plus récent au plus ancien', () => {
    const triees = trierPaiements([
      ligne({ id: 'vieux', creeLe: '2026-11-01T00:00:00.000Z' }),
      ligne({ id: 'recent', creeLe: '2026-11-29T00:00:00.000Z' }),
      ligne({ id: 'alerte', statut: 'a_regulariser', creeLe: '2026-10-01T00:00:00.000Z' }),
    ])
    expect(triees.map((l) => l.id)).toEqual(['alerte', 'recent', 'vieux'])
  })
})
