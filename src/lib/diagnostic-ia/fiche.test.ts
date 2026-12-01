import { describe, expect, it } from 'vitest'
import { idDepartement, lireFiche, normaliser } from './fiche'

const SAISIE = {
  nom: '  Brasserie du Nord ',
  secteur: 'industrie-btp',
  activite: 'Brasserie et embouteillage',
  ville: 'Libreville',
  departements: [
    { label: 'Chefs de ligne', famille: 'production', effectif: 10 },
    { label: 'Maintenance', famille: 'maintenance', effectif: 15 },
  ],
  suite: 'm365',
  licence_ia: 'copilot_chat',
  logiciels: 'GMAO',
  contact: { nom: 'Awa Ndong', email: 'AWA@exemple.ga ', telephone: '+241 07 12 34 56' },
}

describe('normaliser', () => {
  it('retire accents, majuscules et espaces en trop', () => {
    expect(normaliser('  Qualité   HSE ')).toBe('qualite hse')
  })
})

describe('idDepartement', () => {
  it('fabrique un identifiant court et unique', () => {
    const pris = new Set<string>()
    expect(idDepartement('Chefs de ligne', pris)).toBe('chefs_de_ligne')
    expect(idDepartement('Chefs de ligne', pris)).toBe('chefs_de_ligne_2')
    expect(idDepartement('***', pris)).toBe('dept')
  })
})

describe('lireFiche', () => {
  it('nettoie et attribue les identifiants de département', () => {
    const lu = lireFiche(SAISIE, ['industrie-btp'])
    expect(lu.ok).toBe(true)
    if (!lu.ok) return
    expect(lu.fiche.nom).toBe('Brasserie du Nord')
    expect(lu.fiche.contact.email).toBe('awa@exemple.ga')
    expect(lu.fiche.departements.map((d) => d.id)).toEqual(['chefs_de_ligne', 'maintenance'])
  })
  it('refuse un secteur inconnu', () => {
    const lu = lireFiche({ ...SAISIE, secteur: 'inconnu' }, ['industrie-btp'])
    expect(lu).toEqual({ ok: false, error: 'Choisissez un secteur dans la liste.' })
  })
  it('exige au moins un département et au plus 12', () => {
    expect(lireFiche({ ...SAISIE, departements: [] }, ['industrie-btp']).ok).toBe(false)
    const treize = Array.from({ length: 13 }, (_, i) => ({ label: `Service ${i}`, famille: 'rh', effectif: 1 }))
    expect(lireFiche({ ...SAISIE, departements: treize }, ['industrie-btp']).ok).toBe(false)
  })
  it('refuse deux départements du même nom', () => {
    const lu = lireFiche(
      { ...SAISIE, departements: [SAISIE.departements[0], { ...SAISIE.departements[0], label: 'chefs de  ligne' }] },
      ['industrie-btp'],
    )
    expect(lu).toEqual({ ok: false, error: 'Deux départements portent le même nom.' })
  })
  it('refuse une famille ou une licence hors liste, et un e-mail invalide', () => {
    expect(lireFiche({ ...SAISIE, departements: [{ label: 'X', famille: 'autre', effectif: 1 }] }, ['industrie-btp']).ok).toBe(false)
    expect(lireFiche({ ...SAISIE, licence_ia: 'gpt' }, ['industrie-btp']).ok).toBe(false)
    expect(lireFiche({ ...SAISIE, contact: { ...SAISIE.contact, email: 'pas-un-mail' } }, ['industrie-btp']).ok).toBe(false)
  })
})
