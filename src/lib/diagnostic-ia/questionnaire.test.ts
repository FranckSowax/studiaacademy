import { describe, expect, it } from 'vitest'
import {
  bilan, construireEnvoi, etatInitial, lireSauvegarde, peutContinuer, tacheVide, VERSION_SAUVEGARDE, type EtatQuestionnaire,
} from './questionnaire'

const complet = (): EtatQuestionnaire => ({
  ...etatInitial('1762850000000-k3j9x2ab'),
  dept: 'maint', fonction: 'Technicien', level: 2,
  taches: [
    { ...tacheVide('maint_interventions', "Comptes rendus d'intervention", false), freq: 'jour', dur: 'd22', source: ['oral'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] },
    { ...tacheVide('libre-1', 'Suivi du magasin', true), freq: 'semaine', dur: 'd90', source: ['excel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['alerter'] },
  ],
  interests: ['organisation'],
})

describe('peutContinuer', () => {
  it('exige département, fonction et niveau au profil', () => {
    const e = etatInitial('cid-12345678')
    expect(peutContinuer(e, 'profil')).toBe(false)
    expect(peutContinuer({ ...e, dept: 'maint', fonction: 'Te', level: 0 }, 'profil')).toBe(true)
    expect(peutContinuer({ ...e, dept: 'autre', deptLibre: '', fonction: 'Technicien', level: 0 }, 'profil')).toBe(false)
    expect(peutContinuer({ ...e, dept: 'autre', deptLibre: 'Eaux', fonction: 'Technicien', level: 0 }, 'profil')).toBe(true)
  })
  it('exige 1 à 3 tâches, puis fréquence et durée pour chacune', () => {
    const e = complet()
    expect(peutContinuer({ ...e, taches: [] }, 'taches')).toBe(false)
    expect(peutContinuer(e, 'taches')).toBe(true)
    expect(peutContinuer(e, 'detail', 0)).toBe(true)
    expect(peutContinuer({ ...e, taches: [{ ...e.taches[0], dur: null }] }, 'detail', 0)).toBe(false)
  })
})

describe('bilan', () => {
  it('calcule heures, jours, potentiel moyen, badge et classement', () => {
    const b = bilan(complet())
    expect(b.totalHeures).toBe(84 + 69)
    expect(b.jours).toBe(19)
    expect(b.taches.map((t) => t.potentiel)).toEqual([80, 67])
    expect(b.potentielMoyen).toBe(74)
    expect(b.badge.id).toBe('explorateur')
    expect(b.taches[0].label).toBe("Comptes rendus d'intervention")
  })
  it('classe par heures × potentiel décroissant', () => {
    const e = complet()
    const b = bilan({ ...e, taches: [e.taches[1], e.taches[0]] })
    expect(b.taches.map((t) => t.heures)).toEqual([84, 69])
  })
})

describe('construireEnvoi', () => {
  it('produit le corps attendu par le serveur', () => {
    const corps = construireEnvoi(complet())
    expect(corps).toMatchObject({ v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: 'Technicien', level: 2 })
    expect(corps.tasks[0]).toMatchObject({ id: 'maint_interventions', freq: 'jour', dur: 'd22' })
    expect(corps.tasks[1]).toMatchObject({ id: 'libre', label: 'Suivi du magasin' })
    expect(Object.keys(corps)).not.toContain('etape')
  })
})

describe('lireSauvegarde', () => {
  it('relit une sauvegarde valide et rejette le reste', () => {
    const e = complet()
    expect(lireSauvegarde(JSON.stringify({ version: VERSION_SAUVEGARDE, etat: e }))).toEqual(e)
    expect(lireSauvegarde(JSON.stringify({ version: 0, etat: e }))).toBeNull()
    expect(lireSauvegarde('{cassé')).toBeNull()
    expect(lireSauvegarde(null)).toBeNull()
    expect(lireSauvegarde(JSON.stringify({ version: VERSION_SAUVEGARDE, etat: { cid: 'x' } }))).toBeNull()
  })
})
