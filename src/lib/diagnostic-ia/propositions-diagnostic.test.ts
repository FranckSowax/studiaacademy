import { describe, expect, it } from 'vitest'
import { proposerFormations } from './propositions-diagnostic'
import type { PisteId } from './referentiels'
import type { SyntheseStudia } from './synthese'

const TITRES = {
  initiation: "Atelier d'initiation : regagner du temps sur vos tâches réelles",
  chiffres: 'Tableurs et gros fichiers : consolider, fiabiliser, analyser',
  redaction: 'Rédaction assistée : rapports, procédures, e-mails',
  alertes: "Alertes et relances : suivre le travail de l'équipe",
  reunions: 'Réunions efficaces et comptes rendus',
  ressaisie: 'Zéro ressaisie : formulaires, consolidation, alertes',
  referents: 'Programme référents : former vos relais internes',
  clinique: "Clinique à 30 jours : lever les blocages après l'atelier",
}

const LIBELLES_PISTES: Record<PisteId, string> = {
  collecte: 'Collecte et consolidation', redaction: 'Rédaction assistée', analyse: 'Calculs et analyse',
  alertes: 'Alertes et suivi', diffusion: 'Diffusion et collaboration', recherche: "Recherche d'information",
}

interface Signaux {
  repondants?: number
  interets?: Record<string, number>
  pistes?: Partial<Record<PisteId, number>>
  freins?: Record<string, number>
  departements?: SyntheseStudia['departements']
}

/** Une synthèse de 20 répondants, réduite aux signaux lus par les règles. */
function synthese({ repondants = 20, interets = {}, pistes = {}, freins = {}, departements = [] }: Signaux = {}): SyntheseStudia {
  return {
    repondants, heuresParAn: 4320, jours: 540, potentielMoyen: 62, tachesFortPotentiel: 9,
    departements, taches: [], difficultes: [], sources: [], formats: [], niveaux: [],
    interets: Object.entries(interets).map(([id, valeur]) => ({ id, label: `Intérêt ${id}`, valeur })),
    freins: Object.entries(freins).map(([id, valeur]) => ({ id, label: id, valeur })),
    pistes: (Object.entries(pistes) as [PisteId, number][]).map(([id, heures]) => ({ id, label: LIBELLES_PISTES[id], heures, taches: 1 })),
    incoherentes: 0, casCandidats: [], questions: [],
  }
}

const titres = (s: SyntheseStudia) => proposerFormations(s).map((p) => p.titre)
const trouver = (s: SyntheseStudia, titre: string) => proposerFormations(s).find((p) => p.titre === titre)

describe('proposerFormations', () => {
  it('propose toujours l’atelier d’initiation, avec un score de 100 et une justification chiffrée', () => {
    expect(proposerFormations(synthese())).toEqual([
      { titre: TITRES.initiation, score: 100, justification: '20 répondants ; 4 320 h par an décrites, soit 540 jours de travail ; potentiel moyen de 62 sur 100.' },
    ])
  })

  it('ne propose rien sous 3 répondants', () => {
    expect(proposerFormations(synthese({ repondants: 2, interets: { reunions: 2, referent: 2 } }))).toEqual([])
    expect(proposerFormations(synthese({ repondants: 3 }))).toHaveLength(1)
  })

  it('tableurs : intérêt « chiffres » à 25 % et une piste analyse ou collecte avec des heures', () => {
    expect(trouver(synthese({ interets: { chiffres: 8 }, pistes: { analyse: 300 } }), TITRES.chiffres)).toEqual({
      titre: TITRES.chiffres, score: 40,
      justification: '40 % des répondants citent « Intérêt chiffres » ; calculs et analyse : 300 h par an.',
    })
    expect(trouver(synthese({ interets: { chiffres: 5 }, pistes: { collecte: 1840 } }), TITRES.chiffres)?.justification).toBe(
      '25 % des répondants citent « Intérêt chiffres » ; collecte et consolidation : 1 840 h par an.',
    )
    expect(trouver(synthese({ interets: { chiffres: 5 }, pistes: { collecte: 100, analyse: 50 } }), TITRES.chiffres)?.justification).toBe(
      '25 % des répondants citent « Intérêt chiffres » ; calculs et analyse : 50 h par an ; collecte et consolidation : 100 h par an.',
    )
  })
  it('tableurs : pas sous 25 %, ni sans heures sur ces pistes', () => {
    expect(titres(synthese({ interets: { chiffres: 4 }, pistes: { analyse: 300 } }))).not.toContain(TITRES.chiffres)
    expect(titres(synthese({ interets: { chiffres: 8 } }))).not.toContain(TITRES.chiffres)
    expect(titres(synthese({ interets: { chiffres: 8 }, pistes: { redaction: 300 } }))).not.toContain(TITRES.chiffres)
  })

  it('rédaction : intérêt « redaction » à 25 % et la piste rédaction avec des heures', () => {
    expect(trouver(synthese({ interets: { redaction: 12 }, pistes: { redaction: 1840 } }), TITRES.redaction)).toEqual({
      titre: TITRES.redaction, score: 60,
      justification: '60 % des répondants citent « Intérêt redaction » ; rédaction assistée : 1 840 h par an.',
    })
  })
  it('rédaction : pas sous 25 %, ni sans heures de rédaction', () => {
    expect(titres(synthese({ interets: { redaction: 4 }, pistes: { redaction: 500 } }))).not.toContain(TITRES.redaction)
    expect(titres(synthese({ interets: { redaction: 12 }, pistes: { analyse: 500 } }))).not.toContain(TITRES.redaction)
  })

  it('alertes : intérêt « organisation » à 25 % et la piste alertes avec des heures', () => {
    expect(trouver(synthese({ interets: { organisation: 10 }, pistes: { alertes: 90 } }), TITRES.alertes)).toEqual({
      titre: TITRES.alertes, score: 50,
      justification: '50 % des répondants citent « Intérêt organisation » ; alertes et suivi : 90 h par an.',
    })
  })
  it('alertes : pas sous 25 %, ni sans heures d’alertes', () => {
    expect(titres(synthese({ interets: { organisation: 4 }, pistes: { alertes: 90 } }))).not.toContain(TITRES.alertes)
    expect(titres(synthese({ interets: { organisation: 10 } }))).not.toContain(TITRES.alertes)
  })

  it('réunions : intérêt « reunions » à 25 %', () => {
    expect(trouver(synthese({ interets: { reunions: 5 } }), TITRES.reunions)).toEqual({
      titre: TITRES.reunions, score: 26, justification: '25 % des répondants citent « Intérêt reunions ».',
    })
    expect(titres(synthese({ interets: { reunions: 4 } }))).not.toContain(TITRES.reunions)
  })

  it('zéro ressaisie : intérêt « automatiser » à 25 %', () => {
    expect(trouver(synthese({ interets: { automatiser: 15 } }), TITRES.ressaisie)).toEqual({
      titre: TITRES.ressaisie, score: 75, justification: '75 % des répondants citent « Intérêt automatiser ».',
    })
    expect(titres(synthese({ interets: { automatiser: 4 } }))).not.toContain(TITRES.ressaisie)
  })

  it('atelier métier : un par département de la fiche d’au moins 3 répondants, 4 au plus, les plus lourds', () => {
    const dept = (id: string, repondants: number, heures: number, effectif: number | null = 10) => ({ id, label: `Service ${id}`, repondants, effectif, heures })
    const s = synthese({
      departements: [dept('a', 3, 100), dept('b', 5, 900), dept('c', 2, 5000), dept('d', 4, 300), dept('e', 3, 200), dept('f', 6, 50), dept('autre:x', 9, 9999, null)],
    })
    const ateliers = proposerFormations(s).filter((p) => p.titre.startsWith('Atelier métier'))
    expect(ateliers).toEqual([
      { titre: 'Atelier métier Service b : vos tâches les plus lourdes', score: 60, justification: '5 répondants en Service b ; 900 h par an décrites.' },
      { titre: 'Atelier métier Service d : vos tâches les plus lourdes', score: 60, justification: '4 répondants en Service d ; 300 h par an décrites.' },
      { titre: 'Atelier métier Service e : vos tâches les plus lourdes', score: 60, justification: '3 répondants en Service e ; 200 h par an décrites.' },
      { titre: 'Atelier métier Service a : vos tâches les plus lourdes', score: 60, justification: '3 répondants en Service a ; 100 h par an décrites.' },
    ])
  })

  it('programme référents : intérêt « referent » cité par 3 personnes au moins', () => {
    expect(trouver(synthese({ interets: { referent: 3 } }), TITRES.referents)).toEqual({
      titre: TITRES.referents, score: 55, justification: '15 % des répondants citent « Intérêt referent ».',
    })
    expect(titres(synthese({ interets: { referent: 2 } }))).not.toContain(TITRES.referents)
    expect(titres(synthese({ interets: { referent: 1 } }))).not.toContain(TITRES.referents)
  })

  it('clinique : « par où commencer » ou « peur de faire des erreurs » à 25 %', () => {
    expect(trouver(synthese({ freins: { 'Je ne sais pas par où commencer': 5 } }), TITRES.clinique)).toEqual({
      titre: TITRES.clinique, score: 50, justification: '25 % des répondants citent le frein « Je ne sais pas par où commencer ».',
    })
    expect(trouver(synthese({ freins: { 'Je ne sais pas par où commencer': 6, 'Peur de faire des erreurs': 7 } }), TITRES.clinique)?.justification).toBe(
      '30 % des répondants citent le frein « Je ne sais pas par où commencer » ; 35 % des répondants citent le frein « Peur de faire des erreurs ».',
    )
    expect(titres(synthese({ freins: { 'Peur de faire des erreurs': 5 } }))).toContain(TITRES.clinique)
    expect(titres(synthese({ freins: { 'Je ne sais pas par où commencer': 4, 'Peur de faire des erreurs': 4, 'Manque de temps': 20 } }))).not.toContain(TITRES.clinique)
  })

  it('un intérêt ou un frein ne déclenche rien sous 3 personnes, même à 25 % et plus', () => {
    // 2 personnes sur 8 font 25 %, 2 sur 3 font 67 % : la part est atteinte, pas le nombre de personnes.
    for (const repondants of [3, 8]) {
      const s = synthese({
        repondants,
        interets: { chiffres: 2, redaction: 2, organisation: 2, reunions: 2, automatiser: 2, referent: 2 },
        pistes: { analyse: 100, redaction: 100, alertes: 100 },
        freins: { 'Je ne sais pas par où commencer': 2, 'Peur de faire des erreurs': 2 },
      })
      expect(titres(s)).toEqual([TITRES.initiation])
    }
    const s = synthese({ repondants: 8, interets: { reunions: 3 }, freins: { 'Peur de faire des erreurs': 3 } })
    expect(trouver(s, TITRES.reunions)?.justification).toBe('38 % des répondants citent « Intérêt reunions ».')
    expect(trouver(s, TITRES.clinique)?.justification).toBe('38 % des répondants citent le frein « Peur de faire des erreurs ».')
  })

  it('3 personnes ne suffisent pas sous 25 % des répondants', () => {
    const s = synthese({ repondants: 20, interets: { reunions: 3, automatiser: 4 }, freins: { 'Peur de faire des erreurs': 4 } })
    expect(titres(s)).toEqual([TITRES.initiation])
  })

  it('borne les scores calculés entre 26 et 99', () => {
    expect(trouver(synthese({ interets: { reunions: 20 } }), TITRES.reunions)?.score).toBe(99)
    expect(trouver(synthese({ interets: { reunions: 5 } }), TITRES.reunions)?.score).toBe(26)
    expect(trouver(synthese({ repondants: 8, interets: { reunions: 3 } }), TITRES.reunions)?.score).toBe(38)
  })

  it('n’écrit jamais un nombre de personnes inférieur à 3', () => {
    const INTERDIT = /\b1 personne\b|\b2 personnes\b|\bune personne\b|\bdeux personnes\b/i
    const interets = ['chiffres', 'redaction', 'organisation', 'reunions', 'automatiser', 'referent']
    const freins = ['Je ne sais pas par où commencer', 'Peur de faire des erreurs', 'Manque de temps']
    let justifications = 0
    for (let repondants = 3; repondants <= 12; repondants++) {
      for (let n = 1; n <= repondants; n++) {
        const s = synthese({
          repondants,
          interets: Object.fromEntries(interets.map((id) => [id, n])),
          freins: Object.fromEntries(freins.map((id) => [id, n])),
          pistes: { analyse: 100, collecte: 100, redaction: 100, alertes: 100 },
          departements: [
            { id: 'a', label: 'Maintenance', repondants: n, effectif: 15, heures: 2000 },
            { id: 'b', label: 'Finance', repondants: repondants - n, effectif: 6, heures: 300 },
          ],
        })
        for (const p of proposerFormations(s)) {
          justifications++
          expect(p.justification).not.toMatch(INTERDIT)
          // Aucun compte de 1 ou 2, quelle que soit la tournure.
          expect(p.justification).not.toMatch(/(^|[^\d ])\s?[12] (personnes?|répondants?)\b/i)
        }
      }
    }
    expect(justifications).toBeGreaterThan(200)
  })

  it('sort par score décroissant, l’initiation en premier', () => {
    const s = synthese({
      interets: { chiffres: 20, redaction: 8, organisation: 6, reunions: 14, automatiser: 5, referent: 3 },
      pistes: { analyse: 100, redaction: 100, alertes: 100 },
      freins: { 'Peur de faire des erreurs': 9 },
      departements: [{ id: 'a', label: 'Maintenance', repondants: 12, effectif: 15, heures: 2000 }],
    })
    const propositions = proposerFormations(s)
    expect(propositions.map((p) => p.titre)).toEqual([
      TITRES.initiation, TITRES.chiffres, TITRES.reunions, 'Atelier métier Maintenance : vos tâches les plus lourdes',
      TITRES.referents, TITRES.clinique, TITRES.redaction, TITRES.alertes, TITRES.ressaisie,
    ])
    expect(propositions.map((p) => p.score)).toEqual([100, 99, 70, 60, 55, 50, 40, 30, 26])
  })

  it('n’écrit aucun prix ni aucune monnaie', () => {
    const s = synthese({
      interets: { chiffres: 20, redaction: 8, organisation: 6, reunions: 14, automatiser: 5, referent: 3 },
      pistes: { analyse: 100, collecte: 2500, redaction: 100, alertes: 100 },
      freins: { 'Peur de faire des erreurs': 9, 'Je ne sais pas par où commencer': 9 },
      departements: [{ id: 'a', label: 'Maintenance', repondants: 12, effectif: 15, heures: 2000 }],
    })
    for (const p of proposerFormations(s)) {
      expect(`${p.titre} ${p.justification}`).not.toMatch(/fcfa|xaf|cfa|€|\$|prix|tarif|co[uû]t/i)
    }
  })
})
