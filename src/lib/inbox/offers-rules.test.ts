import { describe, expect, it } from 'vitest'
import { offerCard, offerPresentation, offerPrice, parseOfferKey, selectionMessages, selectionTotal, type Offer } from './offers-rules'

const ID = '3123aeec-3076-4af5-8bf6-8ed2ff9307e6'
const offer = (o: Partial<Offer>): Offer => ({
  key: `formation:${ID}`, source: 'formation', id: ID, group: 'formation', title: 'Clavier Express', subtitle: 'Les raccourcis essentiels',
  price: 20000, cover: null, url: 'https://www.studia.academy/formations/en-ligne/pc-express-209h', date: null, place: null, duration: '4 heures', ...o,
})

describe('parseOfferKey', () => {
  it('accepte une clé de formation ou d’événement, refuse le reste', () => {
    expect(parseOfferKey(`formation:${ID}`)).toEqual({ source: 'formation', id: ID })
    expect(parseOfferKey(`evenement:${ID.toUpperCase()}`)).toEqual({ source: 'evenement', id: ID })
    for (const bad of ['', ID, `autre:${ID}`, 'formation:123', `formation:${ID} `, null, 42]) expect(parseOfferKey(bad)).toBeNull()
  })
})

describe('offerCard', () => {
  it('formation en ligne : titre, sous-titre, durée, prix et lien d’inscription', () => {
    const card = offerCard(offer({}))
    for (const attendu of ['*Clavier Express*', 'Les raccourcis essentiels', '🖥️ Formation en ligne', '⏱️ 4 heures', '💰 20', 'S’inscrire : https://www.studia.academy/formations/en-ligne/pc-express-209h']) {
      expect(card).toContain(attendu)
    }
    expect(card).not.toContain('📅')
  })

  it('événement : date, lieu, réservation ; gratuit quand le prix est nul', () => {
    const card = offerCard(offer({ group: 'evenement', source: 'evenement', subtitle: null, price: 0, date: '2026-12-12T09:00:00Z', place: 'Libreville', duration: '2 h' }))
    expect(card).toContain('🎟️ Événement en présentiel')
    expect(card).toContain('📅 ')
    expect(card).toContain('2026')
    expect(card).toContain('📍 Libreville')
    expect(card).toContain('💰 Gratuit')
    expect(card).toContain('Réserver : ')
    expect(card).not.toContain('⏱️')
  })

  it('Upgrade Métier a sa propre ligne', () => {
    expect(offerCard(offer({ group: 'metier' }))).toContain('💼 Upgrade Métier')
    expect(offerPrice({ price: 0 })).toBe('Gratuit')
  })
})

describe('offerPresentation', () => {
  it('salue par le prénom quand il est connu', () => {
    expect(offerPresentation(offer({}), 'Marie').startsWith('Bonjour Marie 👋\nJe vous propose ceci :')).toBe(true)
    expect(offerPresentation(offer({}), null).startsWith('Je vous propose ceci :')).toBe(true)
  })
})

describe('selectionMessages', () => {
  const a = offer({})
  const b = offer({ key: 'formation:11111111-1111-4111-8111-111111111111', title: 'Excel Express', price: 15000 })

  it('une seule offre : pas de récapitulatif', () => {
    const m = selectionMessages({ firstName: 'Marie', offers: [a] })
    expect(m.cards).toHaveLength(1)
    expect(m.recap).toBeNull()
    expect(m.intro).toContain('Bonjour Marie 👋')
  })

  it('plusieurs offres : une fiche chacune et un récapitulatif avec le total', () => {
    const m = selectionMessages({ offers: [a, b], intro: '  Voici ma proposition  ' })
    expect(m.intro).toBe('Voici ma proposition')
    expect(m.cards.map((c) => c.offer.title)).toEqual(['Clavier Express', 'Excel Express'])
    expect(m.recap).toContain('• Clavier Express : ')
    expect(m.recap).toContain('*Total : 35')
    expect(selectionTotal([a, b])).toBe(35000)
  })

  it('tout gratuit : total « Gratuit »', () => {
    expect(selectionMessages({ offers: [offer({ price: 0 }), offer({ price: 0, title: 'B' })] }).recap).toContain('*Total : Gratuit*')
  })
})
