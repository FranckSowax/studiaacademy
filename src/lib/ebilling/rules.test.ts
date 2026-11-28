import { describe, expect, it } from 'vitest'
import {
  PAYMENT_SYSTEM_NAME,
  StartPaymentSchema,
  amountMatches,
  buildReference,
  decideReconcile,
  guessMethod,
  netAfterPayin,
  readBillState,
  shortDescription,
  toLocalMsisdn,
} from './rules'

describe('numéro au format local eBilling', () => {
  it('remplace +241 par 0', () => {
    expect(toLocalMsisdn('+241 77 12 34 56')).toBe('077123456')
    expect(toLocalMsisdn('24166123456')).toBe('066123456')
    expect(toLocalMsisdn('0024177123456')).toBe('077123456')
  })
  it('accepte le format local et le +2410…', () => {
    expect(toLocalMsisdn('077 12 34 56')).toBe('077123456')
    expect(toLocalMsisdn('+241077123456')).toBe('077123456')
  })
  it('refuse un numéro inexploitable', () => {
    expect(toLocalMsisdn('')).toBeNull()
    expect(toLocalMsisdn('12345')).toBeNull()
    expect(toLocalMsisdn('+33 6 12 34 56 78')).toBeNull()
  })
  it('devine l’opérateur par le préfixe', () => {
    expect(guessMethod('077123456')).toBe('airtel_money')
    expect(guessMethod('066123456')).toBe('moov_money')
    expect(guessMethod('011123456')).toBeNull()
  })
  it('noms de collecte eBilling (Moov avec le 1)', () => {
    expect(PAYMENT_SYSTEM_NAME).toEqual({ airtel_money: 'airtelmoney', moov_money: 'moovmoney1' })
  })
})

describe('état d’une facture', () => {
  it('processed et paid valent payé', () => {
    expect(readBillState('processed')).toBe('paye')
    expect(readBillState('PAID')).toBe('paye')
  })
  it('ready et expired valent non payé', () => {
    expect(readBillState('ready')).toBe('non_paye')
    expect(readBillState('expired')).toBe('non_paye')
  })
  it('tout autre état est inconnu', () => {
    expect(readBillState('pending')).toBe('inconnu')
    expect(readBillState(undefined)).toBe('inconnu')
  })
})

describe('réconciliation', () => {
  it('succès : confirme un paiement en attente', () => {
    expect(decideReconcile('en_attente', 'processed', 3)).toBe('confirmer')
  })
  it('abandon : échec seulement après 60 min', () => {
    expect(decideReconcile('en_attente', 'ready', 59)).toBe('rien')
    expect(decideReconcile('en_attente', 'ready', 60)).toBe('echec')
    expect(decideReconcile('en_attente', 'expired', 90)).toBe('echec')
  })
  it('paiement tardif : un échec payé ensuite est confirmé', () => {
    expect(decideReconcile('echec', 'paid', 300)).toBe('confirmer')
    expect(decideReconcile('echec', 'ready', 300)).toBe('rien')
  })
  it('double vérification : un paiement déjà confirmé ne bouge plus', () => {
    expect(decideReconcile('paye', 'processed', 5)).toBe('rien')
    expect(decideReconcile('rembourse', 'processed', 5)).toBe('rien')
  })
  it('état inconnu : ne rien changer', () => {
    expect(decideReconcile('en_attente', 'weird', 500)).toBe('rien')
  })
})

describe('montants', () => {
  it('tolérance de 2 FCFA', () => {
    expect(amountMatches(95000, 95000)).toBe(true)
    expect(amountMatches(95000, 95002)).toBe(true)
    expect(amountMatches(95000, 95003)).toBe(false)
    expect(amountMatches(95000, null)).toBe(false)
  })
  it('net après commission payin de 2,5 %', () => {
    expect(netAfterPayin(10000)).toBe(9750)
  })
  it('montant falsifié : un champ montant dans la requête est rejeté', () => {
    const base = { code: 'STU-F1-0001', telephone: '077123456', operateur: 'airtel_money' }
    expect(StartPaymentSchema.safeParse(base).success).toBe(true)
    expect(StartPaymentSchema.safeParse({ ...base, montant: 100 }).success).toBe(false)
    expect(StartPaymentSchema.safeParse({ ...base, amount: 100 }).success).toBe(false)
  })
  it('rejette un code ou un opérateur invalide', () => {
    expect(StartPaymentSchema.safeParse({ code: 'x', telephone: '077123456', operateur: 'airtel_money' }).success).toBe(false)
    expect(StartPaymentSchema.safeParse({ code: 'STU-F1-0001', telephone: '077123456', operateur: 'stripe' }).success).toBe(false)
  })
})

describe('référence et description', () => {
  it('référence préfixée STUD, unique par seconde', () => {
    expect(buildReference('STU-F1-0001', 1_700_000_000_500)).toBe('STUD-F1-0001-1700000000')
    expect(buildReference('AUTRE-0001', 1_700_000_000_500)).toBe('STUD-AUTRE-0001-1700000000')
  })
  it('description limitée à 100 caractères', () => {
    expect(shortDescription('court')).toBe('court')
    expect(shortDescription('a'.repeat(150))).toHaveLength(100)
  })
})
