import { describe, expect, it } from 'vitest'
import {
  EXPIRATION_MINUTES,
  REFERENCE_RE,
  StartPaymentSchema,
  amountMatches,
  buildReference,
  decideVerification,
  isAmountPayable,
  methodFromPaymentSystem,
  netAfterPayin,
  publicStatus,
  readPortalStatus,
  shortDescription,
  toInternationalMsisdn,
  toLocalMsisdn,
} from './rules'

describe('numéros', () => {
  it('remplace +241 par 0', () => {
    expect(toLocalMsisdn('+241 77 12 34 56')).toBe('077123456')
    expect(toLocalMsisdn('0024166123456')).toBe('066123456')
  })

  it('accepte le format local et le +2410…', () => {
    expect(toLocalMsisdn('077123456')).toBe('077123456')
    expect(toLocalMsisdn('+241077123456')).toBe('077123456')
  })

  it('refuse un numéro inexploitable', () => {
    expect(toLocalMsisdn('+33 6 12 34 56 78')).toBeNull()
    expect(toLocalMsisdn('')).toBeNull()
  })

  it('format international pour la facture : 241 + 8 chiffres', () => {
    expect(toInternationalMsisdn('077123456')).toBe('24177123456')
  })

  it('opérateur d’après le nom renvoyé par le portail', () => {
    expect(methodFromPaymentSystem('airtelmoney')).toBe('airtel_money')
    expect(methodFromPaymentSystem('moovmoney4')).toBe('moov_money')
    expect(methodFromPaymentSystem(null)).toBeNull()
  })
})

describe('référence', () => {
  it('préfixe STUD avant le premier « _ », horodatage, 12 caractères aléatoires', () => {
    const reference = buildReference(1_764_410_000_000, 'a1b2c3d4e5f6')
    expect(reference).toBe('STUD_1764410000000_A1B2C3D4E5F6')
    expect(reference.split('_')[0]).toBe('STUD')
    expect(REFERENCE_RE.test(reference)).toBe(true)
  })

  it('refuse une référence d’une autre forme', () => {
    expect(REFERENCE_RE.test('STUD-F1-0001-1700000000')).toBe(false)
    expect(REFERENCE_RE.test('KAYNUT_1764410000000_A1B2C3D4E5F6')).toBe(false)
    expect(REFERENCE_RE.test('STUD_1764410000000_A1B2C3D4E5F6/../x')).toBe(false)
  })
})

describe('réponse du portail', () => {
  it('terminé vaut payé, échoué vaut échec', () => {
    expect(readPortalStatus({ status: 'completed', is_completed: true })).toBe('paye')
    expect(readPortalStatus({ status: 'expired', is_failed: true })).toBe('echec')
  })

  it('pending, not_found ou réponse vide : toujours en attente', () => {
    expect(readPortalStatus({ status: 'pending', is_pending: true })).toBe('en_attente')
    expect(readPortalStatus({ status: 'not_found' })).toBe('en_attente')
    expect(readPortalStatus(null)).toBe('en_attente')
    // Un simple texte « completed » sans le drapeau ne suffit pas.
    expect(readPortalStatus({ status: 'completed' })).toBe('en_attente')
  })
})

describe('décision sur une ligne', () => {
  const base = { statut: 'en_attente', montant: 25_000, ageMinutes: 3 } as const

  it('payé au bon montant : confirmer', () => {
    expect(decideVerification({ ...base, issue: 'paye', montantPaye: 25_000 })).toBe('confirmer')
    expect(decideVerification({ ...base, issue: 'paye', montantPaye: 30_000 })).toBe('confirmer')
  })

  it('payé mais montant inférieur ou inconnu : à vérifier, jamais confirmé', () => {
    expect(decideVerification({ ...base, issue: 'paye', montantPaye: 100 })).toBe('a_verifier')
    expect(decideVerification({ ...base, issue: 'paye', montantPaye: null })).toBe('a_verifier')
  })

  it('échec côté portail : la ligne en attente passe en échec', () => {
    expect(decideVerification({ ...base, issue: 'echec', montantPaye: null })).toBe('echec')
  })

  it('abandon : expire seulement après la validité + 30 min', () => {
    expect(decideVerification({ ...base, issue: 'en_attente', montantPaye: null, ageMinutes: EXPIRATION_MINUTES - 1 })).toBe('rien')
    expect(decideVerification({ ...base, issue: 'en_attente', montantPaye: 100, ageMinutes: EXPIRATION_MINUTES })).toBe('expirer')
  })

  it('paiement tardif : un échec payé ensuite est confirmé', () => {
    expect(decideVerification({ ...base, statut: 'echec', issue: 'paye', montantPaye: 25_000, ageMinutes: 100 })).toBe('confirmer')
    expect(decideVerification({ ...base, statut: 'echec', issue: 'en_attente', montantPaye: null, ageMinutes: 100 })).toBe('rien')
  })

  it('double vérification : un paiement déjà confirmé ne bouge plus', () => {
    expect(decideVerification({ ...base, statut: 'paye', issue: 'paye', montantPaye: 25_000 })).toBe('rien')
    expect(decideVerification({ ...base, statut: 'rembourse', issue: 'paye', montantPaye: 25_000 })).toBe('rien')
  })
})

describe('statut montré au navigateur', () => {
  it('traduit le statut en base', () => {
    expect(publicStatus('en_attente', false)).toBe('pending')
    expect(publicStatus('paye', false)).toBe('success')
    expect(publicStatus('paye', true)).toBe('a_verifier')
    expect(publicStatus('echec', false)).toBe('failed')
    expect(publicStatus('rembourse', false)).toBe('failed')
  })
})

describe('montants', () => {
  it('bornes du portail : entiers de 100 à 500 000 FCFA', () => {
    expect(isAmountPayable(100)).toBe(true)
    expect(isAmountPayable(500_000)).toBe(true)
    expect(isAmountPayable(99)).toBe(false)
    expect(isAmountPayable(500_001)).toBe(false)
    expect(isAmountPayable(1437.5)).toBe(false)
  })

  it('tolérance de 2 FCFA entre montant enregistré et recalculé', () => {
    expect(amountMatches(95_000, 95_000)).toBe(true)
    expect(amountMatches(95_002, 95_000)).toBe(true)
    expect(amountMatches(95_003, 95_000)).toBe(false)
    expect(amountMatches(95_000, null)).toBe(false)
  })

  it('net après commission payin de 2,5 %', () => {
    expect(netAfterPayin(100_000)).toBe(97_500)
  })

  it('montant falsifié : un champ montant dans la requête est rejeté', () => {
    expect(StartPaymentSchema.safeParse({ code: 'STU-F1-0001' }).success).toBe(true)
    expect(StartPaymentSchema.safeParse({ code: 'STU-F1-0001', montant: 100 }).success).toBe(false)
    expect(StartPaymentSchema.safeParse({ code: 'STU-F1-0001', amount: 100 }).success).toBe(false)
  })

  it('rejette un code invalide', () => {
    expect(StartPaymentSchema.safeParse({ code: 'F1-0001' }).success).toBe(false)
  })
})

describe('description', () => {
  it('limitée à 100 caractères', () => {
    expect(shortDescription('court')).toBe('court')
    expect(shortDescription('x'.repeat(150))).toHaveLength(100)
  })
})
