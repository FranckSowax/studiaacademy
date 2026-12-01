import { describe, expect, it } from 'vitest'
import { controlerCatalogue, lireCatalogue, tachesVisibles, type Catalogue } from './catalogue'

const DEPTS = [
  { id: 'prod', label: 'Production', famille: 'production' as const, effectif: 10 },
  { id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 5 },
]
const tache = (id: string, d: string[], label = `Tâche ${id}`) => ({ id, label, d, kw: ['un', 'deux', 'trois'], pistes: ['redaction' as const] })
const BON: Catalogue = {
  accroche: 'Sur une ligne, on traque chaque arrêt. Faisons pareil avec votre journée.',
  exemples_fonction: ['Chef de ligne', 'Technicien', 'Responsable production'],
  interets_libelles: {},
  taches: [
    tache('emails', ['*'], 'Lire et rédiger des e-mails'),
    tache('reunions', ['*'], 'Réunions et comptes rendus'),
    ...['a', 'b', 'c', 'd'].map((x) => tache(`p_${x}`, ['prod'])),
    ...['a', 'b', 'c', 'd'].map((x) => tache(`m_${x}`, ['maint'])),
  ],
}

describe('tachesVisibles', () => {
  it('réunit les tâches du département et les universelles', () => {
    expect(tachesVisibles(BON, 'prod').map((t) => t.id)).toEqual(['emails', 'reunions', 'p_a', 'p_b', 'p_c', 'p_d'])
  })
})

describe('controlerCatalogue', () => {
  it('accepte un catalogue conforme', () => {
    expect(controlerCatalogue(BON, DEPTS)).toEqual([])
  })
  it('signale un département avec trop peu ou trop de tâches', () => {
    const peu = { ...BON, taches: BON.taches.filter((t) => t.id !== 'm_d') }
    expect(controlerCatalogue(peu, DEPTS)).toContain('« Maintenance » a 5 tâches visibles : il en faut entre 6 et 12.')
    const trop = { ...BON, taches: [...BON.taches, ...Array.from({ length: 7 }, (_, i) => tache(`x${i}`, ['prod']))] }
    expect(controlerCatalogue(trop, DEPTS)).toContain('« Production » a 13 tâches visibles : il en faut entre 6 et 12.')
  })
  it('exige les deux tâches universelles', () => {
    const sans = { ...BON, taches: [...BON.taches.filter((t) => t.id !== 'emails'), tache('p_e', ['prod']), tache('m_e', ['maint'])] }
    expect(controlerCatalogue(sans, DEPTS)).toContain('La tâche universelle « emails » est absente.')
  })
  it('refuse les mots qui nomment une solution', () => {
    for (const label of [
      'Générer le rapport', 'Rapport avec Copilot', 'Suivi par IA', 'Tableau Excel des arrêts', 'Automatiser les relances',
      'Fiches générées à la main', 'Suivi en générant des relevés',
    ]) {
      const c = { ...BON, taches: [...BON.taches.slice(0, -1), tache('m_d', ['maint'], label)] }
      expect(controlerCatalogue(c, DEPTS).some((d) => d.startsWith('« ' + label))).toBe(true)
    }
  })
  it('ne confond pas « ia » ni « générer » avec une partie de mot', () => {
    for (const label of ['Suivi de la fiabilité des machines', 'Notes pour la direction générale', 'Réunions des directeurs généraux', 'Entretien des générateurs', 'Courriers génériques aux clients']) {
      const c = { ...BON, taches: [...BON.taches.slice(0, -1), tache('m_d', ['maint'], label)] }
      expect(controlerCatalogue(c, DEPTS)).toEqual([])
    }
  })
  it('signale libellé trop long, doublon, mots-clés manquants, département inconnu', () => {
    const c: Catalogue = {
      ...BON,
      taches: [
        ...BON.taches.slice(0, -2),
        { ...tache('m_c', ['maint'], 'x'.repeat(71)) },
        { ...tache('m_c', ['maint']), kw: ['un'] },
        tache('z', ['inconnu']),
      ],
    }
    const defauts = controlerCatalogue(c, DEPTS)
    expect(defauts.some((d) => d.includes('dépasse 70 caractères'))).toBe(true)
    expect(defauts).toContain('L’identifiant « m_c » est utilisé deux fois.')
    expect(defauts.some((d) => d.includes('au moins 3 mots-clés'))).toBe(true)
    expect(defauts).toContain('« Tâche z » cite un département inconnu : inconnu.')
  })
})

describe('lireCatalogue', () => {
  it('nettoie les champs et rejette une forme invalide', () => {
    const lu = lireCatalogue({ ...BON, taches: BON.taches.map((t) => ({ ...t, kw: [' UN ', 'Deux', 'trois'] })) })
    expect(lu?.taches[0].kw).toEqual(['un', 'deux', 'trois'])
    expect(lireCatalogue({ accroche: 'x' })).toBeNull()
    expect(lireCatalogue(null)).toBeNull()
  })
  it('écarte les pistes hors liste au lieu de rejeter le catalogue', () => {
    const lu = lireCatalogue({ ...BON, taches: BON.taches.map((t) => ({ ...t, pistes: ['redaction', 'traduction', 42, 'analyse'] })) })
    expect(lu?.taches[0].pistes).toEqual(['redaction', 'analyse'])
    const sans = lireCatalogue({ ...BON, taches: BON.taches.map((t) => ({ id: t.id, label: t.label, d: t.d, kw: t.kw })) })
    expect(sans?.taches[0].pistes).toEqual([])
  })
  it('tronque un libellé d’intérêt trop long et ignore les clés inconnues', () => {
    const lu = lireCatalogue({ ...BON, interets_libelles: { chiffres: 'x'.repeat(95), inconnu: 'Autre', redaction: '  ', reunions: 7 } })
    expect(lu?.interets_libelles).toEqual({ chiffres: 'x'.repeat(80) })
  })
  it('garde les cinq premiers exemples de fonction', () => {
    const lu = lireCatalogue({ ...BON, exemples_fonction: ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept'] })
    expect(lu?.exemples_fonction).toEqual(['Un', 'Deux', 'Trois', 'Quatre', 'Cinq'])
  })
  it('rejette toujours une erreur de structure', () => {
    expect(lireCatalogue({ ...BON, taches: [] })).toBeNull()
    expect(lireCatalogue({ ...BON, taches: [{ ...BON.taches[0], id: 'Id Invalide' }, ...BON.taches.slice(1)] })).toBeNull()
    expect(lireCatalogue({ ...BON, taches: [{ id: 'sans_label', d: ['*'], kw: [] }, ...BON.taches.slice(1)] })).toBeNull()
  })
})
