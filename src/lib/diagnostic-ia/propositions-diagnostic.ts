import type { PisteId } from './referentiels'
import type { SyntheseStudia } from './synthese'

/**
 * Des signaux du diagnostic aux propositions de formation. Module pur, sans modèle : chaque
 * règle se lit dans le tableau ci-dessous et s'explique dans la justification.
 * WHY: aucun prix ici — les prix viennent de la grille `tarifs.ts` au moment du devis.
 */

export interface PropositionDiagnostic { titre: string; justification: string; score: number }

const REPONDANTS_MIN = 3
/**
 * WHY: une proposition est lue par le gérant. Un signal porté par 1 ou 2 personnes ne déclenche
 * donc aucune règle, et une justification n'écrit jamais un nombre de personnes : seulement une
 * part des répondants, qui repose toujours sur 3 personnes au moins.
 */
const PERSONNES_MIN = 3
const PART_MIN = 0.25
const SCORE_INITIATION = 100
const SCORE_ATELIER_METIER = 60
const SCORE_REFERENTS = 55
const SCORE_CLINIQUE = 50
const ATELIERS_METIER_MAX = 4
const FREINS_CLINIQUE = ['Je ne sais pas par où commencer', 'Peur de faire des erreurs']

/** Proposition déclenchée par un centre d'intérêt, parfois confirmée par des heures sur une piste. */
interface RegleInteret { titre: string; interet: string; pistes: PisteId[] }

const REGLES_INTERETS: RegleInteret[] = [
  { titre: 'Tableurs et gros fichiers : consolider, fiabiliser, analyser', interet: 'chiffres', pistes: ['analyse', 'collecte'] },
  { titre: 'Rédaction assistée : rapports, procédures, e-mails', interet: 'redaction', pistes: ['redaction'] },
  { titre: "Alertes et relances : suivre le travail de l'équipe", interet: 'organisation', pistes: ['alertes'] },
  { titre: 'Réunions efficaces et comptes rendus', interet: 'reunions', pistes: [] },
  { titre: 'Zéro ressaisie : formulaires, consolidation, alertes', interet: 'automatiser', pistes: [] },
]

/** @example nombre(1840) // '1 840' */
const nombre = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const minuscule = (texte: string) => texte.charAt(0).toLowerCase() + texte.slice(1)
const phrase = (morceaux: string[]) => `${morceaux.join(' ; ')}.`

/** @example citent(12, 26, '« Rédiger plus vite »') // '46 % des répondants citent « Rédiger plus vite »' */
const citent = (n: number, total: number, quoi: string) => `${Math.round((100 * n) / total)} % des répondants citent ${quoi}`

/** Un signal compte s'il réunit 3 personnes au moins et, sauf mention contraire, 25 % des répondants. */
const assezCite = (n: number, total: number, partMin = PART_MIN) => n >= PERSONNES_MIN && n / total >= partMin

/** Score d'une règle proportionnelle : la part des répondants, en points, bornée entre 26 et 99. */
const scorePart = (part: number) => Math.max(26, Math.min(99, Math.round(part * 100)))

function initiation(s: SyntheseStudia): PropositionDiagnostic {
  return {
    titre: "Atelier d'initiation : regagner du temps sur vos tâches réelles",
    score: SCORE_INITIATION,
    justification: phrase([
      `${s.repondants} répondants`,
      `${nombre(s.heuresParAn)} h par an décrites, soit ${nombre(s.jours)} jours de travail`,
      `potentiel moyen de ${s.potentielMoyen} sur 100`,
    ]),
  }
}

function selonInterets(s: SyntheseStudia): PropositionDiagnostic[] {
  const propositions: PropositionDiagnostic[] = []
  for (const regle of REGLES_INTERETS) {
    const interet = s.interets.find((i) => i.id === regle.interet)
    if (!interet || !assezCite(interet.valeur, s.repondants)) continue
    const pistes = regle.pistes.flatMap((id) => s.pistes.filter((p) => p.id === id && p.heures > 0))
    if (regle.pistes.length > 0 && pistes.length === 0) continue
    propositions.push({
      titre: regle.titre,
      score: scorePart(interet.valeur / s.repondants),
      justification: phrase([
        citent(interet.valeur, s.repondants, `« ${interet.label} »`),
        ...pistes.map((p) => `${minuscule(p.label)} : ${nombre(p.heures)} h par an`),
      ]),
    })
  }
  return propositions
}

/** WHY: un département « Autre » n'a pas d'effectif (null) : il n'est pas dans la fiche, donc pas d'atelier. */
function ateliersMetier(s: SyntheseStudia): PropositionDiagnostic[] {
  return s.departements
    .filter((d) => d.effectif !== null && d.repondants >= REPONDANTS_MIN)
    .sort((a, b) => b.heures - a.heures)
    .slice(0, ATELIERS_METIER_MAX)
    .map((d) => ({
      titre: `Atelier métier ${d.label} : vos tâches les plus lourdes`,
      score: SCORE_ATELIER_METIER,
      // WHY: pas d'heures ici — total moins heures des ateliers donnerait celles d'un petit service isolé.
      justification: phrase([`${d.repondants} répondants en ${d.label}`]),
    }))
}

function referents(s: SyntheseStudia): PropositionDiagnostic[] {
  const interet = s.interets.find((i) => i.id === 'referent')
  // Pas de part minimale ici : quelques relais suffisent, mais jamais moins de 3 personnes.
  if (!interet || !assezCite(interet.valeur, s.repondants, 0)) return []
  return [{
    titre: 'Programme référents : former vos relais internes',
    score: SCORE_REFERENTS,
    justification: phrase([citent(interet.valeur, s.repondants, `« ${interet.label} »`)]),
  }]
}

function clinique(s: SyntheseStudia): PropositionDiagnostic[] {
  const freins = s.freins.filter((f) => FREINS_CLINIQUE.includes(f.id) && assezCite(f.valeur, s.repondants))
  if (freins.length === 0) return []
  return [{
    titre: "Clinique à 30 jours : lever les blocages après l'atelier",
    score: SCORE_CLINIQUE,
    justification: phrase(freins.map((f) => citent(f.valeur, s.repondants, `le frein « ${f.label} »`))),
  }]
}

/**
 * Propositions de formation tirées d'une synthèse, la mieux notée d'abord ; l'atelier
 * d'initiation est toujours en tête. Liste vide sous 3 répondants retenus.
 *
 * @example
 * const propositions = proposerFormations(synthesePourStudia(reponses, fiche, catalogue))
 * // [{ titre: "Atelier d'initiation : …", justification: '26 répondants ; …', score: 100 },
 * //  { titre: 'Rédaction assistée : …', justification: '46 % des répondants citent « … » ; …', score: 46 }, …]
 */
export function proposerFormations(s: SyntheseStudia): PropositionDiagnostic[] {
  if (s.repondants < REPONDANTS_MIN) return []
  // Le tri est stable : à score égal, l'ordre du tableau des règles est gardé.
  return [initiation(s), ...selonInterets(s), ...ateliersMetier(s), ...referents(s), ...clinique(s)].sort((a, b) => b.score - a.score)
}
