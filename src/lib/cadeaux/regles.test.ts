import { describe, expect, it } from 'vitest'
import {
  BENEFICIAIRES_MAX,
  CommandeCadeauSchema,
  coordonneesDejaPrises,
  etatLien,
  nettoyerSaisiePlace,
  totalCadeau,
  verifierBeneficiaire,
  verifierCommande,
} from './regles'

describe('saisie de la place offerte', () => {
  it('nettoie et normalise', () => {
    expect(nettoyerSaisiePlace({ prenom: ' Awa ', nom: 'Ndong', phone: '+24177123456' })).toEqual({
      ok: true,
      prenom: 'Awa',
      nom: 'Ndong',
      phone: '24177123456',
    })
  })
  it('refuse un nom vide, trop long ou un numéro invalide', () => {
    expect(nettoyerSaisiePlace({ prenom: ' ', nom: 'N', phone: '+24177123456' }).ok).toBe(false)
    expect(nettoyerSaisiePlace({ prenom: 'x'.repeat(61), nom: 'N', phone: '+24177123456' }).ok).toBe(false)
    expect(nettoyerSaisiePlace({ prenom: 'A', nom: 'N', phone: '12' }).ok).toBe(false)
  })
  it('ne fait confiance à aucun type', () => {
    expect(nettoyerSaisiePlace(null).ok).toBe(false)
    expect(nettoyerSaisiePlace({ prenom: 1, nom: {}, phone: [] }).ok).toBe(false)
  })
})

const beneficiaire = (over: Record<string, unknown> = {}) => ({
  prenom: 'Awa',
  nom: 'Ndong',
  email: 'awa@exemple.test',
  phone: '+24177123456',
  ...over,
})
const commande = (over: Record<string, unknown> = {}) => ({
  cible: { type: 'formation', id: '11111111-1111-4111-8111-111111111111' },
  acheteur: { nom: 'Jean Client', phone: '+24166000000', email: 'jean@exemple.test' },
  beneficiaires: [beneficiaire()],
  message: 'Bon anniversaire !',
  ...over,
})

describe('saisie d’un cadeau', () => {
  it('accepte une commande complète', () => {
    expect(CommandeCadeauSchema.safeParse(commande()).success).toBe(true)
  })
  it('refuse tout champ de prix ou de montant', () => {
    expect(CommandeCadeauSchema.safeParse(commande({ montant: 100 })).success).toBe(false)
    expect(CommandeCadeauSchema.safeParse(commande({ beneficiaires: [beneficiaire({ prix: 1 })] })).success).toBe(false)
  })
  it(`de 1 à ${BENEFICIAIRES_MAX} bénéficiaires`, () => {
    expect(CommandeCadeauSchema.safeParse(commande({ beneficiaires: [] })).success).toBe(false)
    const trop = Array.from({ length: BENEFICIAIRES_MAX + 1 }, (_, i) => beneficiaire({ email: `p${i}@exemple.test`, phone: undefined }))
    expect(CommandeCadeauSchema.safeParse(commande({ beneficiaires: trop })).success).toBe(false)
  })
  it('mot personnel limité à 500 caractères', () => {
    expect(CommandeCadeauSchema.safeParse(commande({ message: 'x'.repeat(501) })).success).toBe(false)
  })
})

describe('contrôles de la commande', () => {
  const lire = (c: Record<string, unknown>) => CommandeCadeauSchema.parse(c)

  it('chaque bénéficiaire a un e-mail ou un numéro', () => {
    const r = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ email: undefined, phone: undefined })] })))
    expect(r).toEqual({ ok: false, error: 'Indiquez un e-mail ou un numéro WhatsApp pour chaque bénéficiaire.' })
  })
  it('numéros normalisés ; un numéro invalide est refusé', () => {
    const ok = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ phone: '077 12 34 56', email: undefined })] })))
    // Gabon : un numéro à 9 chiffres perd son 0 national à l'international.
    expect(ok.ok && ok.beneficiaires[0].phone).toBe('24177123456')
    const ko = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ phone: '123', email: undefined })] })))
    expect(ko.ok).toBe(false)
  })
  it('pas deux fois le même e-mail ni le même numéro', () => {
    const memeEmail = verifierCommande(
      lire(commande({ beneficiaires: [beneficiaire({ phone: undefined }), beneficiaire({ email: 'AWA@exemple.test', phone: undefined, prenom: 'Bis' })] })),
    )
    expect(memeEmail).toEqual({ ok: false, error: 'Deux bénéficiaires ont les mêmes coordonnées.' })
    const memeNumero = verifierCommande(
      lire(commande({ beneficiaires: [beneficiaire({ email: undefined }), beneficiaire({ email: undefined, phone: '24177123456', prenom: 'Bis' })] })),
    )
    expect(memeNumero.ok).toBe(false)
  })
  it('e-mails mis en minuscules, textes nettoyés', () => {
    const r = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ email: ' Awa@Exemple.test ', prenom: '  Awa ' })] })))
    expect(r.ok && r.beneficiaires[0]).toMatchObject({ email: 'awa@exemple.test', prenom: 'Awa' })
  })
})

describe('un bénéficiaire seul (correction par l’admin)', () => {
  it('mêmes règles que la commande : contact obligatoire, valeurs nettoyées', () => {
    expect(verifierBeneficiaire({ prenom: 'Awa', nom: 'Ndong' }).ok).toBe(false)
    expect(verifierBeneficiaire({ prenom: 'Awa', nom: 'Ndong', email: 'pas-un-email' }).ok).toBe(false)
    expect(verifierBeneficiaire({ prenom: 'Awa', nom: 'Ndong', phone: '12' }).ok).toBe(false)
    expect(verifierBeneficiaire({ prenom: 'Awa', nom: 'Ndong', email: 'Awa@Exemple.test' })).toEqual({
      ok: true,
      beneficiaire: { prenom: 'Awa', nom: 'Ndong', email: 'awa@exemple.test', phone: null },
    })
  })
  it('détecte des coordonnées déjà portées par un autre bénéficiaire', () => {
    const autres = [{ email: 'awa@exemple.test', phone: '24177123456' }]
    expect(coordonneesDejaPrises({ email: 'awa@exemple.test', phone: null }, autres)).toBe(true)
    expect(coordonneesDejaPrises({ email: null, phone: '24177123456' }, autres)).toBe(true)
    expect(coordonneesDejaPrises({ email: 'autre@exemple.test', phone: null }, autres)).toBe(false)
    expect(coordonneesDejaPrises({ email: null, phone: null }, [{ email: null, phone: null }])).toBe(false)
  })
})

describe('total', () => {
  it('prix × nombre, dans les bornes du Mobile Money', () => {
    expect(totalCadeau(95_000, 5)).toEqual({ ok: true, montant: 475_000 })
  })
  it('au-delà de 500 000 FCFA : dit combien de bénéficiaires au plus', () => {
    expect(totalCadeau(95_000, 6)).toEqual({
      ok: false,
      error: 'Le Mobile Money accepte jusqu’à 500 000 FCFA par paiement : 5 bénéficiaires au plus pour cette formation.',
    })
  })
  it('prix nul ou non entier : refusé', () => {
    expect(totalCadeau(0, 1).ok).toBe(false)
    expect(totalCadeau(1000.5, 1).ok).toBe(false)
  })
})

describe('état d’un lien', () => {
  const base = { statut: 'envoye', cadeauStatut: 'paye', dateEvenement: null } as const
  it('activable quand le cadeau est payé et le lien envoyé', () => {
    expect(etatLien(base, '2026-12-01')).toBe('activable')
  })
  it('déjà activé, annulé, ou cadeau non payé', () => {
    expect(etatLien({ ...base, statut: 'active' }, '2026-12-01')).toBe('deja_active')
    expect(etatLien({ ...base, statut: 'annule' }, '2026-12-01')).toBe('indisponible')
    expect(etatLien({ ...base, cadeauStatut: 'en_attente_paiement' }, '2026-12-01')).toBe('indisponible')
    expect(etatLien({ ...base, cadeauStatut: 'annule' }, '2026-12-01')).toBe('indisponible')
  })
  it('événement passé : expiré ; le jour même reste activable', () => {
    expect(etatLien({ ...base, dateEvenement: '2026-11-30' }, '2026-12-01')).toBe('expire')
    expect(etatLien({ ...base, dateEvenement: '2026-12-01' }, '2026-12-01')).toBe('activable')
  })
  it('la date de l’événement se lit à Libreville (UTC+1), pas en UTC', () => {
    // 23 h 30 UTC le 1er = 0 h 30 le 2 à Libreville : le 2, l'événement a lieu « aujourd'hui ».
    expect(etatLien({ ...base, dateEvenement: '2026-12-01T23:30:00+00:00' }, '2026-12-02')).toBe('activable')
    expect(etatLien({ ...base, dateEvenement: '2026-12-01T23:30:00+00:00' }, '2026-12-03')).toBe('expire')
    // 0 h 30 UTC le 2 = 1 h 30 le 2 à Libreville : même jour.
    expect(etatLien({ ...base, dateEvenement: '2026-12-02T00:30:00Z' }, '2026-12-02')).toBe('activable')
  })
})
