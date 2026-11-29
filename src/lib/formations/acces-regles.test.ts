import { describe, expect, it } from 'vitest'
import { STATUTS_AVEC_PLACE, prendUnePlace } from './places'
import { submissionBlocker } from './enrollment-payment'
import { aAcces, motifInscription, peutInscrire, peutRetirer, validerInscriptionManuelle } from './acces-regles'

describe('accès', () => {
  it('ouvert seulement pour active et completed', () => {
    expect(aAcces('active')).toBe(true)
    expect(aAcces('completed')).toBe(true)
    for (const s of ['pending', 'rejected', 'revoked', null, undefined]) expect(aAcces(s)).toBe(false)
  })
})

describe('accès retiré', () => {
  it('ne garde pas de place et permet une nouvelle demande', () => {
    expect((STATUTS_AVEC_PLACE as readonly string[]).includes('revoked')).toBe(false)
    expect(prendUnePlace('revoked')).toBe(false)
    expect(submissionBlocker('revoked')).toBeNull()
  })
})

describe('inscription manuelle', () => {
  it('possible sans inscription, après un refus, un retrait ou une demande en attente', () => {
    for (const s of [null, undefined, 'pending', 'rejected', 'revoked']) expect(peutInscrire(s)).toBe(true)
  })
  it('refusée si l’accès est déjà ouvert', () => {
    expect(peutInscrire('active')).toBe(false)
    expect(peutInscrire('completed')).toBe(false)
  })
  it('motif offert : aucun montant ni mode', () => {
    expect(validerInscriptionManuelle({ motif: 'offert' })).toEqual({
      ok: true,
      paiement: { payment_method: null, payment_amount_fcfa: 0 },
    })
  })
  it('motif payé hors ligne : montant entier positif et mode exigés', () => {
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 25_000, mode: 'cash' })).toEqual({
      ok: true,
      paiement: { payment_method: 'cash', payment_amount_fcfa: 25_000 },
    })
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 0, mode: 'cash' }).ok).toBe(false)
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 12.5, mode: 'cash' }).ok).toBe(false)
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 25_000 }).ok).toBe(false)
  })
  it('libellé du motif', () => {
    expect(motifInscription('offert')).toBe('Accès offert')
    expect(motifInscription('hors_ligne')).toBe('Payé hors ligne')
  })
})

describe('retrait', () => {
  it('seulement sur un accès ouvert', () => {
    expect(peutRetirer('active')).toBe(true)
    expect(peutRetirer('completed')).toBe(true)
    for (const s of ['pending', 'rejected', 'revoked', null]) expect(peutRetirer(s)).toBe(false)
  })
})
