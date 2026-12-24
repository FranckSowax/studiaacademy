import { describe, expect, it } from 'vitest'
import {
  ActionAgentSchema,
  blocageMiseEnVente,
  blocageRelecture,
  DepotSchema,
  estATraiter,
  estJeton,
  lireDateEntretien,
  lireDateSignature,
  lireSrc,
  partFormateur,
  refusDocuments,
  texteParts,
  transitionDepotPermise,
  validerAccord,
  validerConditions,
} from './depots-regles'

const saisie = {
  nom: 'Awa Test',
  telephone: '+241 74 00 00 01',
  titre: 'Excel pour les PME',
  description: 'Une formation pratique de deux jours sur les tableaux et les budgets.',
  formule: 'interactive' as const,
  modalites: ['en_ligne' as const],
  droits: true as const,
  src: 'LinkedIn',
}

describe('dépôt', () => {
  it('normalise un dépôt valide', () => {
    const r = DepotSchema.parse({ ...saisie, prix_souhaite_fcfa: '25 000', email: ' Awa@Exemple.com ' })
    expect(r.telephone).toBe('24174000001')
    expect(r.prix_souhaite_fcfa).toBe(25000)
    expect(r.email).toBe('awa@exemple.com')
    expect(r.src).toBe('linkedin')
    expect(r.lien_support).toBeNull()
  })
  it.each([
    ['droits', { droits: false }],
    ['description courte', { description: 'court' }],
    ['aucune modalité', { modalites: [] }],
    ['lien javascript', { lien_support: 'javascript:alert(1)' }],
    ['prix illisible', { prix_souhaite_fcfa: 'cher' }],
  ])('refuse : %s', (_nom, champ) => {
    expect(DepotSchema.safeParse({ ...saisie, ...champ }).success).toBe(false)
  })
  it('ignore un canal ou un jeton mal formé', () => {
    expect(lireSrc('a b')).toBeNull()
    expect(lireSrc(['x'])).toBeNull()
    expect(estJeton('court')).toBe(false)
    expect(estJeton('a'.repeat(32))).toBe(true)
  })
  it('contrôle les fichiers', () => {
    expect(refusDocuments([{ nom: 'cours.PDF', taille: 10 }], 4)).toBeNull()
    expect(refusDocuments([{ nom: 'cours.pdf', taille: 10 }], 5)).toMatch(/5 fichiers/)
    expect(refusDocuments([{ nom: 'cours.exe', taille: 10 }], 0)).toMatch(/PDF, Word/)
    expect(refusDocuments([{ nom: 'cours.pdf', taille: 51 * 1024 * 1024 }], 0)).toMatch(/50 Mo/)
  })
})

describe('étapes', () => {
  it('rien n’est vendu sans protocole signé puis validation du formateur', () => {
    for (const de of ['recu', 'etude', 'entretien', 'accord_propose', 'accord_accepte', 'preparation', 'relecture', 'refuse', 'retire'] as const) {
      expect(transitionDepotPermise(de, 'en_ligne')).toBe(false)
    }
    expect(transitionDepotPermise('valide', 'en_ligne')).toBe(true)
    expect(transitionDepotPermise('en_ligne', 'accord_propose')).toBe(false)
  })
  it('compte les dossiers qui attendent l’équipe', () => {
    expect(estATraiter({ statut: 'etude', retour_formateur: null })).toBe(false)
    expect(estATraiter({ statut: 'etude', retour_formateur: 'Prix trop bas' })).toBe(true)
    expect(estATraiter({ statut: 'accord_accepte', retour_formateur: null })).toBe(true)
    expect(estATraiter({ statut: 'preparation', retour_formateur: 'Corriger la leçon 2' })).toBe(true)
    expect(estATraiter({ statut: 'relecture', retour_formateur: null })).toBe(false)
  })
  it('lit les dates à l’heure de Libreville', () => {
    const maintenant = new Date('2027-01-01T00:00:00Z')
    expect(lireDateEntretien('2027-01-12T10:00', maintenant)).toBe('2027-01-12T09:00:00.000Z')
    expect(lireDateEntretien('2026-01-12T10:00', maintenant)).toBeNull()
    expect(lireDateEntretien('demain', maintenant)).toBeNull()
    expect(lireDateSignature('2027-01-02', '2027-01-01')).toBeNull()
  })
  it('ne fait pas relire une formation vide', () => {
    const base = { formationId: 'f', lecons: 0, liveCode: null, lien: null, modalites: ['en_ligne' as const] }
    expect(blocageRelecture(base)).toMatch(/aucune leçon/)
    expect(blocageRelecture({ ...base, liveCode: 'abc' })).toMatch(/lien/)
    expect(blocageRelecture({ ...base, lien: 'https://exemple.test' })).toBeNull()
    expect(blocageRelecture({ ...base, lecons: 3 })).toBeNull()
  })
  it('ne met pas en vente un cours vide', () => {
    const base = { statut: 'valide' as const, formationId: 'f', lecons: 0, liveCode: null, datesPubliees: 0 }
    expect(blocageMiseEnVente({ ...base, modalites: ['en_ligne'] })).toMatch(/ni leçon/)
    expect(blocageMiseEnVente({ ...base, modalites: ['en_ligne'], liveCode: 'ABC' })).toBeNull()
    expect(blocageMiseEnVente({ ...base, modalites: ['presentiel'] })).toMatch(/date en présentiel/)
    expect(blocageMiseEnVente({ ...base, modalites: ['presentiel'], datesPubliees: 1 })).toBeNull()
  })
})

describe('conditions et accord', () => {
  const accord = { prix: '25 000', partEnLigne: '50', partPresentiel: '', locauxMode: 'inclus', locauxTarif: '', precisions: '' }
  it('garde vide ce qui n’est pas fixé', () => {
    const r = validerConditions({ partEnLigne: '50', partPresentiel: '', locauxMode: '', locauxTarif: '9', locauxPrecision: '', versement: '', afficherPublic: false })
    expect(r).toMatchObject({ ok: true, valeur: { part_en_ligne_pct: 50, part_presentiel_pct: null, locaux_mode: null, locaux_tarif_fcfa: null } })
  })
  it('exige la part de chaque modalité prévue', () => {
    expect(validerAccord(accord, ['en_ligne']).ok).toBe(true)
    expect(validerAccord(accord, ['en_ligne', 'presentiel'])).toMatchObject({ ok: false, error: expect.stringMatching(/présentiel/) })
    expect(validerAccord({ ...accord, partEnLigne: '' }, ['en_ligne']).ok).toBe(false)
    expect(validerAccord({ ...accord, partEnLigne: '101' }, ['en_ligne']).ok).toBe(false)
  })
  it('exige un tarif quand les locaux sont payants', () => {
    expect(validerAccord({ ...accord, locauxMode: 'payant' }, ['en_ligne']).ok).toBe(false)
  })
  it('arrondit la part à l’inférieur et l’écrit', () => {
    expect(partFormateur(25001, 50)).toBe(12500)
    expect(texteParts({ part_en_ligne_pct: 50, part_presentiel_pct: 40 })).toBe('part du formateur : 50 % en ligne, 40 % en présentiel')
  })
})

describe('agent', () => {
  it('n’accepte que note, étude et passage en étude', () => {
    expect(ActionAgentSchema.safeParse({ note: 'ok', statut: 'etude' }).success).toBe(true)
    expect(ActionAgentSchema.safeParse({ statut: 'en_ligne' }).success).toBe(false)
    expect(ActionAgentSchema.safeParse({ note: 'ok', prix_vente_fcfa: 1 }).success).toBe(false)
    expect(ActionAgentSchema.safeParse({}).success).toBe(false)
  })
})
