import { describe, expect, it } from 'vitest'
import { filtrerCatalogue, SANS_FILTRE, secteurDe } from './catalogue'

const f = (o: object) => ({ titre: 'X', sous_titre: null, categorie: null, type_formation: 'formation_courte', niveau: 'Débutant', prix_fcfa: 0, ...o })
const excel = f({ titre: 'Excel pour la gestion', categorie: 'bureautique', prix_fcfa: 60000 })
const sante = f({ titre: 'Anglais médical', categorie: 'Langues', type_formation: 'formation_certifiante', niveau: 'Avancé', prix_fcfa: 100001 })
const libre = f({ titre: 'Rédiger son CV', sous_titre: 'Avec l’IA' })
const tout = [excel, sante, libre]

describe('filtrerCatalogue', () => {
  it('rend tout, dans l’ordre, sans filtre', () => expect(filtrerCatalogue(tout, SANS_FILTRE)).toEqual(tout))
  it('cherche sans accents ni casse, mots dans le désordre', () => {
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, q: ' MEDICAL anglais ' })).toEqual([sante])
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, q: 'certifiantes' })).toEqual([sante])
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, q: 'excel médical' })).toEqual([])
  })
  it('respecte les bornes de prix', () => {
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, prix: 'gratuit' })).toEqual([libre])
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, prix: 'moins60' })).toEqual([excel])
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, prix: 'plus100' })).toEqual([sante])
  })
  it('combine catégorie, secteur et niveau', () => {
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, type: 'formation_courte', secteur: 'Bureautique' })).toEqual([excel])
    expect(filtrerCatalogue(tout, { ...SANS_FILTRE, type: 'formation_courte', niveau: 'Avancé' })).toEqual([])
  })
})

describe('secteurDe', () => {
  it('met une majuscule et un repli', () => {
    expect(secteurDe({ categorie: 'emploi et carrière' })).toBe('Emploi et carrière')
    expect(secteurDe({ categorie: ' ' })).toBe('Autres formations')
  })
})
