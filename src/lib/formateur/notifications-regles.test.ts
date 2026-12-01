import { describe, expect, it } from 'vitest'
import {
  demainDe,
  destinatairesAttribution,
  notificationAttribuee,
  notificationMessage,
  notificationPaiement,
  notificationRappel,
  notificationRemuneration,
  notificationResultats,
  notificationRetiree,
} from './notifications-regles'

describe('notifications de rémunération et de message', () => {
  it('montant en FCFA et lien vers l’espace formateur', () => {
    expect(notificationRemuneration(25_000, 'IA managers')).toEqual({
      type: 'info',
      title: 'Nouvelle rémunération : 25 000 FCFA',
      message: 'IA managers',
      link: '/professeur/remuneration',
    })
    expect(notificationPaiement(1_500_000, 'Prime')).toMatchObject({ title: 'Paiement effectué : 1 500 000 FCFA', link: '/professeur/remuneration' })
    expect(notificationMessage()).toMatchObject({ title: 'Nouveau message de Studia Academy', link: '/professeur/messages' })
  })
})

const S = '11111111-1111-4111-8111-111111111111'

describe('contenu des notifications', () => {
  it('session attribuée', () => {
    expect(notificationAttribuee({ id: S, titre: 'IA managers', date: '2026-12-04', code: 'NXUPU9' })).toEqual({
      type: 'info',
      title: 'Une session vous est attribuée',
      message: 'IA managers — 4 décembre 2026 (code NXUPU9)',
      link: '/professeur/sessions',
    })
  })
  it('session retirée', () => {
    expect(notificationRetiree({ id: S, titre: 'IA managers', date: null, code: 'NXUPU9' })).toMatchObject({
      type: 'warning',
      title: 'Une session vous a été retirée',
      message: 'IA managers — date à préciser (code NXUPU9)',
    })
  })
  it('rappel et résultats : un lien propre à la session, pour ne jamais les créer deux fois', () => {
    const rappel = notificationRappel({ id: S, titre: 'IA managers', date: '2026-12-04', code: 'NXUPU9' })
    const resultats = notificationResultats({ id: S, titre: 'IA managers', date: '2026-12-04', code: 'NXUPU9' })
    expect(rappel.link).toBe(`/professeur/sessions?rappel=${S}`)
    expect(resultats.link).toBe(`/professeur/sessions/${S}`)
    expect(rappel.title).toBe('Rappel : session demain')
    expect(resultats.type).toBe('success')
  })
})

describe('destinataires après une attribution', () => {
  it('nouvel animateur seul quand il n’y en avait pas', () => {
    expect(destinatairesAttribution(null, 'c2')).toEqual({ nouveau: true, ancien: null })
  })
  it('prévient aussi l’ancien quand il change', () => {
    expect(destinatairesAttribution('c1', 'c2')).toEqual({ nouveau: true, ancien: 'c1' })
  })
  it('même formateur : aucune notification', () => {
    expect(destinatairesAttribution('c2', 'c2')).toEqual({ nouveau: false, ancien: null })
  })
})

describe('veille d’une session', () => {
  it('rend le lendemain d’une date AAAA-MM-JJ, y compris en fin de mois et d’année', () => {
    expect(demainDe('2026-12-03')).toBe('2026-12-04')
    expect(demainDe('2026-11-30')).toBe('2026-12-01')
    expect(demainDe('2026-12-31')).toBe('2027-01-01')
  })
})
