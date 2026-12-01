import { describe, expect, it } from 'vitest'
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import type { ContenuReponse, TacheValidee } from './reponse'
import type { LigneReponse } from './reponses-lecture'
import { ID_AUTRES_SERVICES, SEUIL_REPONDANTS, synthesePourDirection, synthesePourStudia } from './synthese'

const FICHE: Fiche = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [
    { id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 },
    { id: 'finance', label: 'Finance', famille: 'finance', effectif: 6 },
  ],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}

const CATALOGUE: Catalogue = {
  accroche: 'Où part votre temps à la brasserie ?',
  exemples_fonction: [],
  interets_libelles: { chiffres: 'Mieux lire les chiffres de production' },
  taches: [
    { id: 'emails', label: 'Traiter les e-mails', d: ['*'], kw: ['mail', 'message', 'courrier'], pistes: [] },
    { id: 'reunions', label: 'Préparer et suivre les réunions', d: ['*'], kw: ['reunion', 'compte rendu', 'point'], pistes: [] },
    { id: 'maint_interventions', label: 'Suivre les interventions', d: ['maint'], kw: ['intervention', 'panne', 'depannage'], pistes: [] },
    { id: 'compta_rapprochement', label: 'Rapprocher les comptes', d: ['finance'], kw: ['rapprochement', 'banque', 'compte'], pistes: [] },
  ],
}

type Extras = Partial<Pick<TacheValidee, 'label' | 'custom' | 'source' | 'pain' | 'wish' | 'ideal'>>

/** Une tâche telle que la collecte l'enregistre : heures et potentiel sont écrits à la main. */
const tache = (id: string, hours: number, potential: number, extras: Extras = {}): TacheValidee => ({
  id, label: CATALOGUE.taches.find((t) => t.id === id)?.label ?? id, freq: 'jour', dur: 'd22',
  source: [], pain: [], format: null, audience: [], wish: [], ideal: '', custom: false, hours, potential, ...extras,
})

type Profil = Partial<Pick<ContenuReponse, 'level' | 'interests' | 'formatPref' | 'brakes' | 'question'>> & { libre?: string; incoherente?: boolean }

/** Une ligne de réponse ; chaque texte libre et le cid portent une sentinelle numérotée. */
function reponse(n: number, dept: string, tasks: TacheValidee[], profil: Profil = {}): LigneReponse {
  const { libre, incoherente, ...contenu } = profil
  const total = tasks.reduce((s, t) => s + t.hours, 0)
  return {
    id: `r-${n}`,
    departement_id: dept,
    departement_libre: libre ? libre.toLowerCase() : null,
    contenu: {
      v: 1, cid: `CIDSECRET-${n}`, dept, deptLibre: libre ?? '', famille: null, fonction: `SENTINELLE-FONCTION-${n}`, level: 1,
      interests: [], formatPref: [], brakes: [], question: `SENTINELLE-QUESTION-${n}`,
      ...contenu,
      tasks: tasks.map((t) => ({ ...t, ideal: t.ideal || `SENTINELLE-IDEAL-${n}` })),
      totalHours: total,
    },
    total_heures: total,
    incoherente: incoherente ?? false,
    envois: 1,
    recue_le: `2026-12-0${n}T08:00:00.000Z`,
  }
}

// Jeu de référence : 5 réponses retenues (3 en maintenance, 1 en finance, 1 « Autre ») et 1 incohérente.
const R1 = reponse(1, 'maint', [
  tache('emails', 84, 60, { source: ['mails'], pain: ['rediger'], wish: ['premier_jet'] }),
  tache('maint_interventions', 345, 80, { source: ['papier'], pain: ['ressaisir'], wish: ['rassembler'] }),
], { level: 0, interests: ['redaction', 'chiffres'], formatPref: ['Demi-journée'], brakes: ['Manque de temps'] })
const R2 = reponse(2, 'maint', [
  tache('emails', 84, 50, { source: ['mails'] }),
  // Tâche libre rattachée au catalogue : elle garde les mots de l'employé.
  tache('maint_interventions', 173, 70, { label: 'SENTINELLE-TACHE-2', custom: true, source: ['excel'], pain: ['calculer'], wish: ['calculs'] }),
], { level: 1, interests: ['redaction'], formatPref: ['Demi-journée'], brakes: ['Peur de faire des erreurs'] })
const R3 = reponse(3, 'maint', [
  tache('custom', 35, 30, { label: 'SENTINELLE-TACHE-3', custom: true, source: ['oral'], pain: ['retrouver'], wish: ['alerter'] }),
], { level: 3, interests: ['referent'] })
const R4 = reponse(4, 'finance', [
  tache('compta_rapprochement', 100, 90, { source: ['logiciel'], pain: ['diffuser'], wish: ['retrouver'] }),
], { level: 2, interests: ['chiffres'], formatPref: ['Journée complète'], brakes: ['Manque de temps'] })
const R5 = reponse(5, 'autre', [tache('reunions', 46, 40, { wish: ['diffuser'] })], { libre: 'SENTINELLE-DEPT-5' })
const R6 = reponse(6, 'finance', [
  tache('emails', 1725, 97, { label: 'SENTINELLE-TACHE-6', pain: ['rediger'], source: ['papier'], wish: ['premier_jet'] }),
], { incoherente: true, interests: ['automatiser'], formatPref: ['Tutoriels à suivre seul'], brakes: ['Manque de temps'] })
const JEU = [R1, R2, R3, R4, R5, R6]
/** Une deuxième réponse retenue en finance : « Autres services » atteint alors 3 répondants. */
const R7 = reponse(7, 'finance', [tache('emails', 20, 45)])

// Jeu « large » : assez de monde sur certains choix pour qu'ils passent le seuil de 3 personnes.
const G1 = reponse(1, 'maint', [
  tache('emails', 84, 60, { source: ['mails'], pain: ['rediger'] }),
  tache('maint_interventions', 345, 80, { source: ['papier'], pain: ['ressaisir'] }),
], { level: 0, interests: ['redaction', 'chiffres'], formatPref: ['Demi-journée'], brakes: ['Manque de temps'] })
const G2 = reponse(2, 'maint', [
  tache('emails', 84, 50, { source: ['mails'], pain: ['rediger'] }),
  tache('maint_interventions', 173, 70, { label: 'SENTINELLE-TACHE-2', custom: true, source: ['papier'], pain: ['calculer'] }),
], { level: 0, interests: ['redaction'], formatPref: ['Demi-journée'], brakes: ['Manque de temps'] })
const G3 = reponse(3, 'maint', [
  tache('maint_interventions', 100, 60, { source: ['papier'], pain: ['ressaisir'] }),
  tache('custom', 35, 30, { label: 'SENTINELLE-TACHE-3', custom: true, source: ['oral'] }),
], { level: 0, interests: ['redaction', 'referent'], formatPref: ['Demi-journée'], brakes: ['Manque de temps'] })
const G4 = reponse(4, 'finance', [
  tache('emails', 40, 40, { source: ['mails'], pain: ['rediger'] }),
  tache('compta_rapprochement', 100, 90, { source: ['logiciel'] }),
], { level: 2, interests: ['chiffres'], formatPref: ['Journée complète'] })
const G5 = reponse(5, 'autre', [tache('reunions', 46, 40)], { libre: 'SENTINELLE-DEPT-5' })
const LARGE = [G1, G2, G3, G4, G5]

// Scénario de soustraction : Production 3, Maintenance 3, RH 1. Les 137 h sont celles de la personne RH.
const HEURES_RH = 137
const FICHE_3: Fiche = {
  ...FICHE,
  departements: [
    { id: 'prod', label: 'Production', famille: 'production', effectif: 20 },
    { id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 },
    { id: 'rh', label: 'Ressources humaines', famille: 'rh', effectif: 2 },
  ],
}
const SOUSTRACTION = [
  reponse(1, 'prod', [tache('emails', 100, 50)], { interests: ['redaction'] }),
  reponse(2, 'prod', [tache('emails', 110, 50)], { interests: ['redaction'] }),
  reponse(3, 'prod', [tache('emails', 120, 50)], { interests: ['redaction'] }),
  reponse(4, 'maint', [tache('maint_interventions', 50, 60, { pain: ['ressaisir'] })]),
  reponse(5, 'maint', [tache('maint_interventions', 60, 60, { pain: ['ressaisir'] })]),
  reponse(6, 'maint', [tache('maint_interventions', 70, 60, { pain: ['ressaisir'] })]),
  reponse(7, 'rh', [tache('reunions', HEURES_RH, 40, { pain: ['rediger'], source: ['oral'] })], { level: 3, interests: ['referent'], brakes: ['Manque de temps'] }),
]

const direction = (reponses: LigneReponse[], fiche: Fiche = FICHE) => {
  const s = synthesePourDirection(reponses, fiche, CATALOGUE)
  if (!s) throw new Error('synthèse attendue')
  return s
}
const studia = (reponses: LigneReponse[]) => synthesePourStudia(reponses, FICHE, CATALOGUE)

/** Jeux tirés au sort, toujours les mêmes : départements, tâches et choix répartis sans régularité. */
function jeuTire(graine: number, taille: number): LigneReponse[] {
  let x = graine
  const tirer = (n: number) => ((x = (x * 1103515245 + 12345) % 2147483648), x % n)
  const parmi = <T,>(liste: readonly T[]) => liste[tirer(liste.length)]
  const partie = <T,>(liste: readonly T[]) => liste.filter(() => tirer(3) === 0)
  return Array.from({ length: taille }, (_, n) =>
    reponse(n + 1, parmi(['maint', 'maint', 'finance', 'autre', 'disparu']), Array.from({ length: 1 + tirer(3) }, () =>
      tache(parmi(['emails', 'reunions', 'maint_interventions', 'compta_rapprochement', 'custom', 'disparue']), 5 + tirer(200), tirer(100), {
        pain: partie(['rediger', 'ressaisir', 'calculer', 'retrouver'] as const), source: partie(['mails', 'papier', 'excel', 'oral'] as const),
      }),
    ), {
      level: parmi([0, 1, 2, 3] as const), interests: partie(['redaction', 'chiffres', 'referent', 'reunions'] as const),
      formatPref: partie(['Demi-journée', 'Journée complète'] as const), brakes: partie(['Manque de temps', 'Peur de faire des erreurs'] as const),
      incoherente: tirer(9) === 0,
    }),
  )
}
const TIRAGES = Array.from({ length: 30 }, (_, i) => jeuTire(i + 1, 3 + (i % 11)))

const total = (nombres: number[]) => nombres.reduce((s, n) => s + n, 0)
/** Répondants retenus dont une tâche au moins cite cette difficulté ou cette source. */
const contributeurs = (reponses: LigneReponse[], champ: 'pain' | 'source', id: string) =>
  reponses.filter((r) => !r.incoherente && r.contenu.tasks.some((t) => (t[champ] as readonly string[]).includes(id))).length

describe('synthesePourDirection', () => {
  it('calcule les totaux sans la réponse incohérente', () => {
    const s = direction(JEU)
    expect(s.repondants).toBe(5)
    expect(s.heuresParAn).toBe(867)
    expect(s.jours).toBe(108)
    expect(s.potentielMoyen).toBe(60)
    expect(s.tachesFortPotentiel).toBe(3)
  })

  it('ne liste que les tâches citées par 3 personnes au moins, le reste sous « Autres tâches »', () => {
    // La tâche libre rattachée (G2) compte dans sa tâche du catalogue ; « Autres tâches » réunit G3, G4 et G5.
    expect(direction(LARGE).taches).toEqual([
      { id: 'maint_interventions', label: 'Suivre les interventions', citations: 3, heures: 618, potentielMoyen: 70 },
      { id: 'emails', label: 'Traiter les e-mails', citations: 3, heures: 208, potentielMoyen: 50 },
      { id: 'custom', label: 'Autres tâches', citations: 3, heures: 181, potentielMoyen: 53 },
    ])
  })

  it('verse tout sous « Autres tâches » quand aucune tâche n’est citée par 3 personnes', () => {
    expect(direction(JEU).taches).toEqual([{ id: 'custom', label: 'Autres tâches', citations: 5, heures: 867, potentielMoyen: 60 }])
  })

  it('compte pour « Autres tâches » des personnes distinctes, identifiant absent du catalogue compris', () => {
    const r = reponse(8, 'maint', [tache('disparue', 10, 20), tache('custom', 30, 40, { custom: true }), tache('custom', 5, 60, { custom: true })])
    expect(direction([R1, R2, r]).taches).toEqual([{ id: 'custom', label: 'Autres tâches', citations: 3, heures: 731, potentielMoyen: 54 }])
  })

  it('fond la plus petite tâche listée dans « Autres tâches » plutôt que de laisser un reste de 1 ou 2 personnes', () => {
    // Sans cela, total − tâches listées donnerait les heures de la seule personne RH.
    const s = direction(SOUSTRACTION, FICHE_3)
    expect(s.taches).toEqual([
      { id: 'emails', label: 'Traiter les e-mails', citations: 3, heures: 330, potentielMoyen: 50 },
      { id: 'custom', label: 'Autres tâches', citations: 4, heures: 180 + HEURES_RH, potentielMoyen: 55 },
    ])
  })

  it('ne nomme que les 10 tâches les plus lourdes, les suivantes allant sous « Autres tâches »', () => {
    const taches = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, label: `Tâche numéro ${i}`, d: ['*'], kw: ['a', 'b', 'c'], pistes: [] }))
    const reponses = [1, 2, 3].map((n) => reponse(n, 'maint', taches.map((t, i) => tache(t.id, 10 + i, 50))))
    const s = synthesePourDirection(reponses, FICHE, { ...CATALOGUE, taches })
    expect(s?.taches).toHaveLength(11)
    expect(s?.taches[0].id).toBe('t11')
    expect(s?.taches.map((t) => t.id)).not.toContain('t0')
    expect(s?.taches.at(-1)).toEqual({ id: 'custom', label: 'Autres tâches', citations: 3, heures: 63, potentielMoyen: 50 })
  })

  it('retire des listes comptées tout choix qui réunit moins de 3 personnes', () => {
    const s = direction(LARGE)
    // « ressaisir » pèse 445 h mais ne vient que de 2 personnes : la ligne disparaît.
    expect(s.difficultes).toEqual([{ id: 'rediger', label: 'Rédiger ou mettre en forme', valeur: 208 }])
    expect(s.sources.map((l) => [l.id, l.valeur])).toEqual([['papier', 618], ['mails', 208]])
    expect(s.interets).toEqual([{ id: 'redaction', label: 'Rédiger plus vite et mieux', valeur: 3 }])
    expect(s.formats).toEqual([{ id: 'Demi-journée', label: 'Demi-journée', valeur: 3 }])
    expect(s.freins).toEqual([{ id: 'Manque de temps', label: 'Manque de temps', valeur: 3 }])
    expect(s.niveaux).toEqual([{ id: '0', label: 'Jamais essayé', valeur: 3 }])
  })

  it('vide les listes comptées quand aucun choix ne réunit 3 personnes', () => {
    const s = direction(JEU)
    for (const liste of [s.difficultes, s.sources, s.interets, s.formats, s.freins, s.niveaux]) expect(liste).toEqual([])
  })

  it('fond aussi le plus petit département affiché quand « Autres services » compterait 1 ou 2 répondants', () => {
    const s = direction(JEU)
    expect(s.departements).toEqual([{ id: ID_AUTRES_SERVICES, label: 'Autres services', repondants: 5, effectif: null, heures: 867 }])
    expect(s.heuresParAn).toBe(867)
    expect(s.repondants).toBe(5)
  })

  it('garde tous les départements quand chacun atteint 3 répondants', () => {
    expect(direction([R1, R2, R3]).departements).toEqual([{ id: 'maint', label: 'Maintenance', repondants: 3, effectif: 15, heures: 721 }])
  })

  it('Production 3, Maintenance 3, RH 1 : les heures de la personne RH ne se déduisent d’aucune soustraction', () => {
    const s = direction(SOUSTRACTION, FICHE_3)
    // À égalité de répondants, le département le moins lourd en heures rejoint « Autres services ».
    expect(s.departements).toEqual([
      { id: 'prod', label: 'Production', repondants: 3, effectif: 20, heures: 330 },
      { id: ID_AUTRES_SERVICES, label: 'Autres services', repondants: 4, effectif: null, heures: 180 + HEURES_RH },
    ])
    // Totaux et lignes des deux tableaux en heures, puis toutes leurs différences deux à deux.
    const valeurs = [s.heuresParAn, ...s.departements.map((d) => d.heures), ...s.taches.map((t) => t.heures)]
    const deductibles = new Set([
      ...valeurs,
      ...valeurs.flatMap((a) => valeurs.map((b) => Math.abs(a - b))),
      s.heuresParAn - total(s.departements.map((d) => d.heures)),
      s.heuresParAn - total(s.taches.map((t) => t.heures)),
    ])
    expect(deductibles).not.toContain(HEURES_RH)
    expect(s.repondants - total(s.departements.map((d) => d.repondants))).toBe(0)
    // Rien de ce que la personne RH est seule à avoir choisi n'apparaît.
    expect(s.interets.map((l) => l.id)).toEqual(['redaction'])
    expect(s.freins).toEqual([])
    expect(s.niveaux.map((l) => l.id)).toEqual(['1'])
    expect(s.difficultes.map((l) => l.id)).toEqual(['ressaisir'])
    expect(s.sources).toEqual([])
  })

  it.each([
    ['le jeu de référence', JEU, FICHE], ['le jeu de référence et une réponse de plus', [...JEU, R7], FICHE], ['le jeu large', LARGE, FICHE],
    ['3 réponses', [R1, R2, R3], FICHE], ['le scénario de soustraction', SOUSTRACTION, FICHE_3],
    ...TIRAGES.map((jeu, i) => [`le tirage ${i + 1}`, jeu, FICHE] as [string, LigneReponse[], Fiche]),
  ] as [string, LigneReponse[], Fiche][])('anti petit effectif : %s', (_nom, reponses, fiche) => {
    const s = synthesePourDirection(reponses, fiche, CATALOGUE)
    if (!s) {
      expect(reponses.filter((r) => !r.incoherente).length).toBeLessThan(SEUIL_REPONDANTS)
      return
    }
    // Aucune ligne ne repose sur moins de 3 répondants.
    for (const d of s.departements) expect(d.repondants).toBeGreaterThanOrEqual(SEUIL_REPONDANTS)
    for (const t of s.taches) expect(t.citations).toBeGreaterThanOrEqual(SEUIL_REPONDANTS)
    for (const l of [...s.interets, ...s.formats, ...s.freins, ...s.niveaux]) expect(l.valeur).toBeGreaterThanOrEqual(SEUIL_REPONDANTS)
    for (const l of s.difficultes) expect(contributeurs(reponses, 'pain', l.id)).toBeGreaterThanOrEqual(SEUIL_REPONDANTS)
    for (const l of s.sources) expect(contributeurs(reponses, 'source', l.id)).toBeGreaterThanOrEqual(SEUIL_REPONDANTS)
    // Aucune ligne masquée : les lignes affichées refont exactement les totaux.
    expect(total(s.departements.map((d) => d.repondants))).toBe(s.repondants)
    expect(total(s.departements.map((d) => d.heures))).toBe(s.heuresParAn)
    expect(total(s.taches.map((t) => t.heures))).toBe(s.heuresParAn)
  })

  it('garde un département de 3 répondants à côté d’« Autres services » dès que celui-ci atteint 3 répondants', () => {
    const s = direction([...JEU, R7])
    expect(s.departements).toEqual([
      { id: 'maint', label: 'Maintenance', repondants: 3, effectif: 15, heures: 721 },
      { id: ID_AUTRES_SERVICES, label: 'Autres services', repondants: 3, effectif: null, heures: 166 },
    ])
    expect(s.departements.map((d) => d.id)).not.toContain('finance')
  })

  it('vaut null sous 3 réponses retenues, les incohérentes ne comptant pas', () => {
    expect(SEUIL_REPONDANTS).toBe(3)
    expect(synthesePourDirection([], FICHE, CATALOGUE)).toBeNull()
    expect(synthesePourDirection([R1, R2, R6], FICHE, CATALOGUE)).toBeNull()
    expect(synthesePourDirection([R1, R2, R3], FICHE, CATALOGUE)).not.toBeNull()
  })

  it('anti-fuite : aucune fonction, aucun texte libre, aucun identifiant de navigateur', () => {
    // Les sentinelles sont bien dans les données : la vue de l'équipe, elle, les contient.
    expect(JSON.stringify(studia([...JEU, R7]))).toContain('SENTINELLE-FONCTION-1')
    for (const reponses of [JEU, [...JEU, R7], [R1, R2, R3]]) {
      const json = JSON.stringify(synthesePourDirection(reponses, FICHE, CATALOGUE))
      expect(json).not.toContain('SENTINELLE')
      expect(json).not.toContain('sentinelle')
      expect(json).not.toContain('CIDSECRET')
      expect(json).not.toContain('"cid"')
      expect(json).not.toContain('"fonction"')
    }
  })

  it('n’expose que les champs agrégés prévus', () => {
    expect(Object.keys(direction(JEU)).sort()).toEqual([
      'departements', 'difficultes', 'formats', 'freins', 'heuresParAn', 'interets', 'jours', 'niveaux',
      'potentielMoyen', 'repondants', 'sources', 'taches', 'tachesFortPotentiel',
    ])
  })
})

describe('synthesePourStudia', () => {
  it('reprend les mêmes totaux que la direction', () => {
    const s = studia(JEU)
    const d = direction(JEU)
    expect(s.repondants).toBe(d.repondants)
    expect(s.heuresParAn).toBe(d.heuresParAn)
    expect(s.jours).toBe(d.jours)
    expect(s.potentielMoyen).toBe(d.potentielMoyen)
    expect(s.tachesFortPotentiel).toBe(d.tachesFortPotentiel)
  })

  it('garde tout le détail, même porté par une seule personne', () => {
    const s = studia(JEU)
    expect(s.taches).toEqual([
      { id: 'maint_interventions', label: 'Suivre les interventions', citations: 2, heures: 518, potentielMoyen: 75 },
      { id: 'emails', label: 'Traiter les e-mails', citations: 2, heures: 168, potentielMoyen: 55 },
      { id: 'compta_rapprochement', label: 'Rapprocher les comptes', citations: 1, heures: 100, potentielMoyen: 90 },
      { id: 'reunions', label: 'Préparer et suivre les réunions', citations: 1, heures: 46, potentielMoyen: 40 },
      { id: 'custom', label: 'Autres tâches', citations: 1, heures: 35, potentielMoyen: 30 },
    ])
    expect(s.difficultes).toEqual([
      { id: 'ressaisir', label: 'Recopier ou ressaisir', valeur: 345 },
      { id: 'calculer', label: 'Faire les calculs', valeur: 173 },
      { id: 'diffuser', label: 'Diffuser, relancer', valeur: 100 },
      { id: 'rediger', label: 'Rédiger ou mettre en forme', valeur: 84 },
      { id: 'retrouver', label: 'Retrouver une information', valeur: 35 },
    ])
    expect(s.sources.map((l) => [l.id, l.valeur])).toEqual([['papier', 345], ['excel', 173], ['mails', 168], ['logiciel', 100], ['oral', 35]])
    expect(s.interets).toEqual([
      { id: 'chiffres', label: 'Mieux lire les chiffres de production', valeur: 2 },
      { id: 'redaction', label: 'Rédiger plus vite et mieux', valeur: 2 },
      { id: 'referent', label: 'Devenir le relais de mon service', valeur: 1 },
    ])
    expect(s.formats).toEqual([
      { id: 'Demi-journée', label: 'Demi-journée', valeur: 2 },
      { id: 'Journée complète', label: 'Journée complète', valeur: 1 },
    ])
    expect(s.freins).toEqual([
      { id: 'Manque de temps', label: 'Manque de temps', valeur: 2 },
      { id: 'Peur de faire des erreurs', label: 'Peur de faire des erreurs', valeur: 1 },
    ])
    expect(s.niveaux).toEqual([
      { id: '1', label: 'Testé une ou deux fois', valeur: 2 },
      { id: '0', label: 'Jamais essayé', valeur: 1 },
      { id: '2', label: 'De temps en temps', valeur: 1 },
      { id: '3', label: 'Régulièrement', valeur: 1 },
    ])
  })

  it('ne garde que les 10 tâches les plus lourdes', () => {
    const taches = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, label: `Tâche numéro ${i}`, d: ['*'], kw: ['a', 'b', 'c'], pistes: [] }))
    const reponses = [0, 1, 2, 3].map((n) => reponse(n + 1, 'maint', [0, 1, 2].map((k) => tache(`t${n * 3 + k}`, 10 + n * 3 + k, 50))))
    const s = synthesePourStudia(reponses, FICHE, { ...CATALOGUE, taches })
    expect(s.taches).toHaveLength(10)
    expect(s.taches[0].id).toBe('t11')
    expect(s.taches.map((t) => t.id)).not.toContain('t0')
  })

  it('liste tous les départements sans fusion, plus une ligne par libellé « Autre »', () => {
    expect(studia(JEU).departements).toEqual([
      { id: 'maint', label: 'Maintenance', repondants: 3, effectif: 15, heures: 721 },
      { id: 'finance', label: 'Finance', repondants: 1, effectif: 6, heures: 100 },
      { id: 'autre:sentinelle-dept-5', label: 'Autre : sentinelle-dept-5', repondants: 1, effectif: null, heures: 46 },
    ])
  })

  it('regroupe deux réponses « Autre » de même libellé normalisé', () => {
    const jumelle = reponse(9, 'autre', [tache('emails', 10, 40)], { libre: 'SENTINELLE-DEPT-5' })
    const autre = studia([...JEU, jumelle]).departements.at(-1)
    expect(autre).toMatchObject({ repondants: 2, heures: 56 })
  })

  it('compte les réponses incohérentes et les écarte des agrégats', () => {
    const s = studia(JEU)
    expect(s.incoherentes).toBe(1)
    expect(s.interets.map((l) => l.id)).not.toContain('automatiser')
    expect(JSON.stringify(s)).not.toContain('SENTINELLE-FONCTION-6')
    expect(JSON.stringify(s)).not.toContain('SENTINELLE-QUESTION-6')
  })

  it('pondère les pistes de solution par les heures', () => {
    expect(studia(JEU).pistes).toEqual([
      { id: 'collecte', label: 'Collecte et consolidation', heures: 345, taches: 1 },
      { id: 'analyse', label: 'Calculs et analyse', heures: 173, taches: 1 },
      { id: 'diffusion', label: 'Diffusion et collaboration', heures: 146, taches: 2 },
      { id: 'recherche', label: "Recherche d'information", heures: 135, taches: 2 },
      { id: 'redaction', label: 'Rédaction assistée', heures: 84, taches: 1 },
      { id: 'alertes', label: 'Alertes et suivi', heures: 35, taches: 1 },
    ])
  })

  it('classe les cas candidats par heures × potentiel, avec les mots de l’employé', () => {
    const cas = studia(JEU).casCandidats
    expect(cas.map((c) => c.heures * c.potentiel)).toEqual([27600, 12110, 9000, 5040, 4200, 1840, 1050])
    expect(cas[0]).toEqual({
      label: 'Suivre les interventions', custom: false, departement: 'Maintenance', fonction: 'SENTINELLE-FONCTION-1',
      heures: 345, potentiel: 80, ideal: 'SENTINELLE-IDEAL-1',
    })
    expect(cas[1]).toMatchObject({ label: 'SENTINELLE-TACHE-2', custom: true, departement: 'Maintenance' })
    expect(cas[5]).toMatchObject({ departement: 'Autre : SENTINELLE-DEPT-5' })
  })

  it('ne garde que 12 cas candidats', () => {
    const reponses = [1, 2, 3, 4, 5].map((n) => reponse(n, 'maint', [tache('emails', n, 50), tache('reunions', n + 10, 50), tache('custom', n + 20, 50, { custom: true })]))
    const cas = studia(reponses).casCandidats
    expect(cas).toHaveLength(12)
    expect(cas[0].heures).toBe(25)
  })

  it('garde les questions non vides des réponses retenues', () => {
    const muette = reponse(8, 'maint', [tache('emails', 10, 40)], { question: '   ' })
    expect(studia([...JEU, muette]).questions).toEqual([1, 2, 3, 4, 5].map((n) => `SENTINELLE-QUESTION-${n}`))
  })

  it('reste calculable sans aucune réponse', () => {
    const s = studia([])
    expect(s).toMatchObject({ repondants: 0, heuresParAn: 0, jours: 0, potentielMoyen: 0, incoherentes: 0, pistes: [], casCandidats: [], questions: [] })
    expect(s.departements.map((d) => d.repondants)).toEqual([0, 0])
  })
})

describe('règles des pistes de solution', () => {
  const pistesDe = (extras: Extras) => studia([reponse(1, 'maint', [tache('emails', 50, 50, extras)])]).pistes.map((p) => p.id)

  it.each([
    ['souhait rassembler', { wish: ['rassembler'] }, ['collecte']],
    ['difficulté ressaisir', { pain: ['ressaisir'] }, ['collecte']],
    ['difficulté rassembler', { pain: ['rassembler'] }, ['collecte']],
    ['source papier', { source: ['papier'] }, ['collecte']],
    ['souhait premier jet', { wish: ['premier_jet'] }, ['redaction']],
    ['difficulté rédiger', { pain: ['rediger'] }, ['redaction']],
    ['souhait calculs', { wish: ['calculs'] }, ['analyse']],
    ['difficulté calculer', { pain: ['calculer'] }, ['analyse']],
    ['souhait alerter', { wish: ['alerter'] }, ['alertes']],
    ['souhait diffuser', { wish: ['diffuser'] }, ['diffusion']],
    ['difficulté diffuser', { pain: ['diffuser'] }, ['diffusion']],
    ['souhait retrouver', { wish: ['retrouver'] }, ['recherche']],
    ['difficulté retrouver', { pain: ['retrouver'] }, ['recherche']],
  ] as [string, Extras, string[]][])('%s', (_nom, extras, attendues) => {
    expect(pistesDe(extras)).toEqual(attendues)
  })

  it('ne déclenche rien pour une source orale, une vérification ou une tâche sans signal', () => {
    expect(pistesDe({ source: ['oral', 'excel', 'collegues'] })).toEqual([])
    expect(pistesDe({ pain: ['verifier'] })).toEqual([])
    expect(pistesDe({})).toEqual([])
  })

  it('laisse une même tâche déclencher plusieurs pistes sans doubler ses heures dans chacune', () => {
    const s = studia([reponse(1, 'maint', [tache('emails', 50, 50, { wish: ['rassembler', 'premier_jet'], pain: ['ressaisir', 'rediger'], source: ['papier'] })])])
    expect(s.pistes).toEqual([
      { id: 'collecte', label: 'Collecte et consolidation', heures: 50, taches: 1 },
      { id: 'redaction', label: 'Rédaction assistée', heures: 50, taches: 1 },
    ])
  })
})
