import { describe, expect, it } from 'vitest'
import { correspond, type FicheCalendrier, groupeDe, grouper, phraseEcheance, prixPrepa, titreGroupe, versFicheCalendrier } from './calendrier'
import type { Concours } from './regles'

const AUJ = '2026-12-30'

const fiche = (over: Partial<FicheCalendrier> = {}): FicheCalendrier => ({
  id: 'x',
  slug: 'x',
  famille: 'concours_ecole',
  zone: 'afrique_centrale',
  intitule: 'Concours d’entrée ENA Gabon',
  organisme: 'École Nationale d’Administration',
  statut: 'prevu',
  date_ouverture: null,
  date_limite: null,
  date_epreuve: null,
  dates_note: null,
  prepa_prix_fcfa: 50_000,
  image_url: null,
  date_verif: null,
  ...over,
})

describe('correspond', () => {
  it('trouve par sigle, par organisme et sans accents', () => {
    expect(correspond(fiche(), 'ena')).toBe(true)
    expect(correspond(fiche(), 'ecole nationale')).toBe(true)
    expect(correspond(fiche(), 'GABON ENA')).toBe(true)
    expect(correspond(fiche(), 'beac')).toBe(false)
  })

  it('cherche en début de mot, pas au milieu', () => {
    expect(correspond(fiche({ intitule: 'Partenariat', organisme: 'Org' }), 'ena')).toBe(false)
  })

  it('accepte un code d’examen avec ou sans tiret', () => {
    const ai = fiche({ intitule: 'Azure AI Fundamentals (examen AI-901)', organisme: 'Microsoft' })
    expect(correspond(ai, 'AI-901')).toBe(true)
    expect(correspond(ai, 'ai901')).toBe(true)
  })

  it('garde tout pour une recherche vide ou sans lettre', () => {
    expect(correspond(fiche(), '  ')).toBe(true)
    expect(correspond(fiche(), '-')).toBe(true)
  })
})

describe('groupes', () => {
  it('sépare les examens permanents des dates pas encore publiées', () => {
    expect(groupeDe(fiche({ statut: 'permanent' }), AUJ)).toBe('libre')
    expect(groupeDe(fiche({ statut: 'a_confirmer' }), AUJ)).toBe('a_venir')
    expect(groupeDe(fiche({ date_limite: '2027-01-29' }), AUJ)).toBe('2027-01')
    expect(groupeDe(fiche({ statut: 'ouvert', date_limite: '2026-12-01' }), AUJ)).toBe('clos')
  })

  it('garde l’ordre d’arrivée', () => {
    const g = grouper([fiche({ date_limite: '2027-01-29' }), fiche({ statut: 'permanent' }), fiche({ statut: 'permanent' })], AUJ)
    expect(g.map(([cle, liste]) => [titreGroupe(cle), liste.length])).toEqual([
      ['Janvier 2027', 1],
      ['À passer quand vous voulez', 2],
    ])
  })
})

describe('phraseEcheance', () => {
  it('distingue ouverture, fermeture et épreuve', () => {
    expect(phraseEcheance({ date: '2027-01-18', quoi: 'ouverture', jours: 19 })).toBe('Ouvre dans 19 jours')
    expect(phraseEcheance({ date: '2026-12-31', quoi: 'cloture', jours: 1 })).toBe('Ferme demain')
    expect(phraseEcheance({ date: AUJ, quoi: 'epreuve', jours: 0 })).toBe('Épreuve aujourd’hui')
    expect(phraseEcheance({ date: null, quoi: null, jours: null })).toBeNull()
  })
})

describe('prixPrepa', () => {
  it('garde les durées dans la fiche envoyée au navigateur', () => {
    const durees_prepa = { standard: 5, intensif: 3, commando: 2 }
    expect(versFicheCalendrier({ ...fiche(), durees_prepa } as Concours).durees_prepa).toEqual(durees_prepa)
  })

  it('suit les durées réelles de la préparation', () => {
    const f = fiche({ date_epreuve: '2027-02-14', durees_prepa: { standard: 5, intensif: 3, commando: 2 } })
    expect(prixPrepa(f, '2027-01-11')).toEqual({ prix: 50_000, formule: 'standard', aPartirDe: true })
    expect(prixPrepa(f, '2027-01-12')).toEqual({ prix: 75_000, formule: 'intensif', aPartirDe: false })
  })

  it('suit le formulaire de la fiche', () => {
    expect(prixPrepa(fiche({ famille: 'recrutement' }), AUJ)).toEqual({ prix: 30_000, formule: null, aPartirDe: false })
    expect(prixPrepa(fiche({ date_epreuve: '2027-01-15' }), AUJ)).toEqual({ prix: 100_000, formule: 'commando', aPartirDe: false })
    expect(prixPrepa(fiche(), AUJ)).toEqual({ prix: 50_000, formule: 'standard', aPartirDe: true })
    expect(prixPrepa(fiche({ prepa_prix_fcfa: null }), AUJ).prix).toBeNull()
  })
})

describe('aide à l’inscription seule', () => {
  it('annonce le prix de l’aide, jamais celui d’une préparation, quelle que soit la famille', () => {
    for (const famille of ['stage', 'bourse', 'concours_ecole'] as const) {
      expect(prixPrepa(fiche({ famille, offre: 'inscription_seule', date_limite: '2027-01-07' }), AUJ)).toEqual({
        prix: 10_000,
        formule: null,
        aPartirDe: false,
      })
    }
  })
  it('ne change rien à une fiche sans offre (base pas encore migrée)', () => {
    expect(prixPrepa(fiche({ offre: undefined }), AUJ)).toEqual(prixPrepa(fiche({ offre: 'preparation' }), AUJ))
  })
})
