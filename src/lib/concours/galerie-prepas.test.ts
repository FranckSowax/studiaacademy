import { describe, expect, it } from 'vitest'
import { avecCouvertures, cartesPrepas, type FormationPrepaGalerie } from './galerie-prepas'

const fiche = (p: Partial<Parameters<typeof cartesPrepas>[0][number]> = {}) => ({
  id: 'c1',
  slug: 'tcf',
  famille: 'certification' as const,
  statut: 'ouvert' as const,
  intitule: 'TCF Canada',
  organisme: 'Institut français',
  prepa_titre: null,
  prepa_prix_fcfa: null,
  image_url: null,
  image_type: null,
  date_ouverture: null,
  date_limite: null,
  date_epreuve: null,
  ...p,
})

const formation = (p: Partial<FormationPrepaGalerie> = {}): FormationPrepaGalerie => ({
  id: 'f1',
  titre: 'Prépa TCF',
  sous_titre: null,
  cover_image: 'https://x/standard.jpg',
  prix_fcfa: 50_000,
  formule_concours: 'standard',
  concours_id: 'c1',
  ...p,
})

describe('cartesPrepas', () => {
  it('ignore les fiches sans formation rattachée', () => {
    expect(cartesPrepas([fiche()], [], '2026-12-18')).toEqual([])
  })

  it('prend la couverture et le titre de la Standard, et liste les formules dans l’ordre', () => {
    const [c] = cartesPrepas(
      [fiche()],
      [
        formation({ id: 'f3', formule_concours: 'commando', cover_image: 'https://x/commando.jpg', titre: 'Commando', prix_fcfa: 100_000 }),
        formation(),
      ],
      '2026-12-18',
    )
    expect(c!.cover).toBe('https://x/standard.jpg')
    expect(c!.titre).toBe('Prépa TCF')
    expect(c!.formules).toEqual(['standard', 'commando'])
    expect(c!.prix).toBe(50_000)
    expect(c!.prixAPartirDe).toBe(true)
  })

  it('se replie sur une autre formule, puis sur l’affiche de la fiche', () => {
    const [a] = cartesPrepas([fiche()], [formation({ cover_image: null }), formation({ id: 'f2', formule_concours: 'intensif', cover_image: 'https://x/i.jpg' })], '2026-12-18')
    expect(a!.cover).toBe('https://x/i.jpg')
    const [b] = cartesPrepas([fiche({ image_url: 'https://x/affiche.jpg', image_type: 'affiche' })], [formation({ cover_image: null })], '2026-12-18')
    expect(b!.cover).toBe('https://x/affiche.jpg')
    const [l] = cartesPrepas([fiche({ image_url: 'https://x/logo.png', image_type: 'logo' })], [formation({ cover_image: null })], '2026-12-18')
    expect(l!.cover).toBeNull()
  })

  it('le prix et le titre de la fiche l’emportent', () => {
    const [c] = cartesPrepas([fiche({ prepa_prix_fcfa: 45_000, prepa_titre: 'Objectif NCLC 7' })], [formation()], '2026-12-18')
    expect(c!.prix).toBe(45_000)
    expect(c!.titre).toBe('Objectif NCLC 7')
  })

  it('annonce le prix de la formule conseillée selon le temps restant', () => {
    const carte = (date_epreuve: string) => cartesPrepas([fiche({ prepa_prix_fcfa: 50_000, date_epreuve })], [formation()], '2026-12-30')[0]!
    expect(carte('2027-01-15')).toMatchObject({ prix: 100_000, formulePrix: 'commando', prixAPartirDe: false })
    expect(carte('2027-02-20')).toMatchObject({ prix: 75_000, formulePrix: 'intensif', prixAPartirDe: false })
    expect(carte('2027-04-24')).toMatchObject({ prix: 50_000, formulePrix: 'standard', prixAPartirDe: true })
  })

  it('annonce le prix unique d’un recrutement, sans formule', () => {
    const [c] = cartesPrepas([fiche({ famille: 'recrutement', prepa_prix_fcfa: 50_000 })], [formation()], '2026-12-30')
    expect(c).toMatchObject({ prix: 30_000, formulePrix: null, prixAPartirDe: false })
  })

  it('trie par échéance la plus proche, les fiches sans date en dernier', () => {
    const cartes = cartesPrepas(
      [fiche({ id: 'a', slug: 'a' }), fiche({ id: 'b', slug: 'b', date_limite: '2027-03-01' }), fiche({ id: 'c', slug: 'c', date_epreuve: '2027-01-10' })],
      [formation({ concours_id: 'a' }), formation({ concours_id: 'b' }), formation({ concours_id: 'c' })],
      '2026-12-18',
    )
    expect(cartes.map((c) => c.slug)).toEqual(['c', 'b', 'a'])
  })
})

describe('avecCouvertures', () => {
  it('donne à chaque fiche la couverture de sa préparation, la Standard d’abord, et null sans préparation', () => {
    const r = avecCouvertures(
      [fiche(), fiche({ id: 'c2' }), fiche({ id: 'c3' })],
      [
        formation({ formule_concours: 'commando', cover_image: 'https://x/commando.jpg' }),
        formation(),
        formation({ concours_id: 'c2', cover_image: '  ' }),
      ],
    )
    expect(r.map((c) => c.couverture_prepa)).toEqual(['https://x/standard.jpg', null, null])
  })
})
