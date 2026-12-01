import { describe, expect, it } from 'vitest'
import { compterNonLus, doitPrevenirEquipe, regrouperParJour, validerCorps, type MessageFil } from './messages-regles'

const message = (over: Partial<MessageFil> = {}): MessageFil => ({
  id: 'm1',
  auteur: 'formateur',
  corps: 'Bonjour',
  luLe: null,
  createdAt: '2026-12-01T09:05:00Z',
  ...over,
})

describe('corps d’un message', () => {
  it('retire les espaces en bord', () => {
    expect(validerCorps('  Bonjour \n')).toEqual({ ok: true, corps: 'Bonjour' })
  })
  it('accepte 2 000 caractères, refuse 2 001', () => {
    expect(validerCorps('a'.repeat(2000)).ok).toBe(true)
    expect(validerCorps('a'.repeat(2001))).toEqual({ ok: false, error: 'Votre message dépasse 2 000 caractères.' })
  })
  it('refuse un message vide ou fait d’espaces, et ce qui n’est pas du texte', () => {
    expect(validerCorps('   ')).toEqual({ ok: false, error: 'Écrivez votre message.' })
    expect(validerCorps(null).ok).toBe(false)
    expect(validerCorps(42).ok).toBe(false)
  })
})

describe('non-lus', () => {
  const fil = [
    message({ id: 'a', auteur: 'formateur' }),
    message({ id: 'b', auteur: 'formateur', luLe: '2026-12-01T10:00:00Z' }),
    message({ id: 'c', auteur: 'admin' }),
    message({ id: 'd', auteur: 'admin' }),
  ]
  it('pour un lecteur, les messages de l’autre partie qui n’ont pas été lus', () => {
    expect(compterNonLus(fil, 'admin')).toBe(1)
    expect(compterNonLus(fil, 'formateur')).toBe(2)
    expect(compterNonLus([], 'admin')).toBe(0)
  })
  it('l’équipe n’est prévenue qu’au premier non-lu d’un fil', () => {
    expect(doitPrevenirEquipe(0)).toBe(true)
    expect(doitPrevenirEquipe(1)).toBe(false)
  })
})

describe('regroupement par jour', () => {
  const libelles = { formateur: 'Vous', admin: 'Studia Academy' }
  it('du plus ancien au plus récent, par jour de Libreville, avec l’auteur et l’heure', () => {
    const fil = [
      message({ id: 'b', auteur: 'admin', corps: 'Bien reçu', createdAt: '2026-12-01T09:05:00Z' }),
      // 23 h 30 UTC le 30 novembre = 0 h 30 le 1er décembre à Libreville.
      message({ id: 'a', auteur: 'formateur', corps: 'Question', createdAt: '2026-11-30T23:30:00Z' }),
      message({ id: 'z', auteur: 'formateur', corps: 'Hier', createdAt: '2026-11-29T15:00:00Z' }),
    ]
    const jours = regrouperParJour(fil, 'formateur', libelles, '2026-12-01')
    expect(jours.map((j) => j.libelle)).toEqual(['29 novembre 2026', 'Aujourd’hui'])
    expect(jours[1].messages).toEqual([
      { id: 'a', deMoi: true, auteur: 'Vous', corps: 'Question', heure: '00:30' },
      { id: 'b', deMoi: false, auteur: 'Studia Academy', corps: 'Bien reçu', heure: '10:05' },
    ])
  })
  it('côté admin, les messages de l’administration sont les siens', () => {
    const jours = regrouperParJour([message({ auteur: 'admin' })], 'admin', { formateur: 'Awa Ndong', admin: 'Studia Academy' }, '2026-12-05')
    expect(jours[0].libelle).toBe('1 décembre 2026')
    expect(jours[0].messages[0]).toMatchObject({ deMoi: true, auteur: 'Studia Academy' })
  })
  it('« Hier » pour la veille', () => {
    const jours = regrouperParJour([message({ createdAt: '2026-11-30T12:00:00Z' })], 'admin', libelles, '2026-12-01')
    expect(jours[0].libelle).toBe('Hier')
  })
  it('aucun jour sans message', () => {
    expect(regrouperParJour([], 'admin', libelles, '2026-12-01')).toEqual([])
  })
})
