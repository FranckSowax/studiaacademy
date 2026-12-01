import { describe, expect, it } from 'vitest'
import { DEPARTEMENT_AUTRE, ficheLisible, idDepartement, lireFiche, normaliser } from './fiche'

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
  it('n’attribue jamais « autre », réservé au choix « Autre » du questionnaire', () => {
    const pris = new Set<string>()
    expect(idDepartement('Autre', pris)).toBe('autre_2')
    expect(idDepartement('AUTRE ', pris)).toBe('autre_3')
    expect(pris.has(DEPARTEMENT_AUTRE)).toBe(false)
  })
})

describe('ficheLisible', () => {
  const MINIMALE = { nom: 'Brasserie du Nord', departements: [{ id: 'maint', label: 'Maintenance' }] }
  it('accepte la forme minimale lue par le questionnaire public', () => {
    expect(ficheLisible(MINIMALE)).toBe(true)
    const lu = lireFiche(SAISIE, ['industrie-btp'])
    expect(lu.ok && ficheLisible(lu.fiche)).toBe(true)
  })
  it('refuse tout ce qui n’a pas un nom et des départements identifiés', () => {
    for (const v of [
      null, undefined, 'texte', 3, [], {}, { nom: 'X' }, { departements: [] }, { nom: 3, departements: [] },
      { nom: 'X', departements: 'maint' }, { nom: 'X', departements: [null] }, { nom: 'X', departements: ['maint'] },
      { nom: 'X', departements: [{ id: 'maint' }] }, { nom: 'X', departements: [{ id: 3, label: 'Maintenance' }] },
    ]) {
      expect(ficheLisible(v)).toBe(false)
    }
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
  it('donne à un département nommé « Autre » un identifiant distinct du choix « Autre »', () => {
    const lu = lireFiche(
      { ...SAISIE, departements: [{ label: 'Autre', famille: 'administration', effectif: 4 }, SAISIE.departements[1]] },
      ['industrie-btp'],
    )
    expect(lu.ok && lu.fiche.departements.map((d) => d.id)).toEqual(['autre_2', 'maintenance'])
    expect(lu.ok && lu.fiche.departements[0].label).toBe('Autre')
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
