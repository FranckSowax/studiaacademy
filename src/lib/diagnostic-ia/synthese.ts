import { joursDeTravail } from './baremes'
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import {
  DIFFICULTES, FORMATS, FREINS, INTERETS, NIVEAUX_IA, SOURCES,
  type DifficulteId, type PisteId, type SouhaitId, type SourceId,
} from './referentiels'
import type { TacheValidee } from './reponse'
import type { LigneReponse } from './reponses-lecture'

/**
 * Synthèse des réponses d'un diagnostic. Module pur, deux vues :
 * - direction : des agrégats seulement, jamais une donnée individuelle ;
 * - studia : les mêmes agrégats, plus ce qui sert à préparer l'atelier.
 *
 * WHY: la vue direction est assemblée champ par champ à partir de nombres, d'identifiants et de
 * libellés des référentiels, du catalogue et de la fiche. Aucun texte saisi par un employé
 * (fonction, tâche libre, résultat idéal, question, département libre) n'entre dans sa construction.
 */

export const SEUIL_REPONDANTS = 3
export const ID_AUTRES_SERVICES = 'autres'
const LIBELLE_AUTRES_SERVICES = 'Autres services'
const LIBELLE_AUTRES_TACHES = 'Autres tâches'
// WHY: écrits ici et non importés de reponse.ts ou fiche.ts, qui chargent Zod : ce module reste
// sans dépendance à l'exécution. Mêmes valeurs que TACHE_LIBRE et DEPARTEMENT_AUTRE.
const ID_TACHE_LIBRE = 'custom'
const ID_DEPARTEMENT_AUTRE = 'autre'
const SEUIL_FORT_POTENTIEL = 70
const TACHES_AFFICHEES = 10
const CAS_AFFICHES = 12

export interface LigneComptee { id: string; label: string; valeur: number }

interface LigneDepartement { id: string; label: string; repondants: number; effectif: number | null; heures: number }
interface LigneTache { id: string; label: string; citations: number; heures: number; potentielMoyen: number }

export interface SyntheseDirection {
  /** Réponses retenues (cohérentes). */
  repondants: number
  heuresParAn: number
  jours: number
  /** Moyenne des potentiels des tâches, arrondie. */
  potentielMoyen: number
  /** Tâches de potentiel 70 et plus. */
  tachesFortPotentiel: number
  departements: LigneDepartement[]
  /** Les 10 premières par heures. */
  taches: LigneTache[]
  /** valeur = heures des tâches concernées. */
  difficultes: LigneComptee[]
  /** valeur = heures des tâches concernées. */
  sources: LigneComptee[]
  /** valeur = nombre de personnes, comme pour les listes suivantes. */
  interets: LigneComptee[]
  formats: LigneComptee[]
  freins: LigneComptee[]
  niveaux: LigneComptee[]
}

export interface SyntheseStudia extends Omit<SyntheseDirection, 'departements'> {
  /** Sans fusion : tous les départements, plus une ligne « Autre » par libellé libre normalisé. */
  departements: SyntheseDirection['departements']
  incoherentes: number
  pistes: { id: PisteId; label: string; heures: number; taches: number }[]
  /** Les 12 premiers par heures × potentiel. */
  casCandidats: { label: string; custom: boolean; departement: string; fonction: string; heures: number; potentiel: number; ideal: string }[]
  /** Questions libres non vides. */
  questions: string[]
}

const somme = (nombres: number[]) => nombres.reduce((s, n) => s + n, 0)
const moyenne = (nombres: number[]) => (nombres.length > 0 ? Math.round(somme(nombres) / nombres.length) : 0)
const heuresDe = (r: LigneReponse) => somme(r.contenu.tasks.map((t) => t.hours))
const retenir = (reponses: LigneReponse[]) => reponses.filter((r) => !r.incoherente)

/** Lignes de valeur positive, la plus forte d'abord ; à égalité, l'ordre du référentiel est gardé. */
const classer = (lignes: LigneComptee[]) => lignes.filter((l) => l.valeur > 0).sort((a, b) => b.valeur - a.valeur)

/** Heures des tâches qui citent chaque entrée du référentiel. */
function heuresParEntree(taches: TacheValidee[], champ: 'pain' | 'source', referentiel: readonly { id: string; label: string }[]): LigneComptee[] {
  return classer(
    referentiel.map((e) => ({
      id: e.id,
      label: e.label,
      valeur: somme(taches.filter((t) => (t[champ] as readonly string[]).includes(e.id)).map((t) => t.hours)),
    })),
  )
}

/** Nombre de personnes qui citent chaque entrée. */
function personnesParEntree(
  retenues: LigneReponse[],
  citees: (r: LigneReponse) => readonly string[],
  entrees: readonly { id: string; label: string }[],
): LigneComptee[] {
  return classer(entrees.map((e) => ({ ...e, valeur: retenues.filter((r) => citees(r).includes(e.id)).length })))
}

/**
 * Tâches regroupées par identifiant du catalogue. WHY: le libellé vient toujours du catalogue ;
 * une tâche libre non rattachée, ou d'identifiant inconnu, tombe sous « Autres tâches » — les
 * mots de l'employé ne sont jamais repris ici.
 */
function tachesPesantes(retenues: LigneReponse[], catalogue: Catalogue): LigneTache[] {
  const libelles = new Map(catalogue.taches.map((t) => [t.id, t.label]))
  const groupes = new Map<string, { label: string; citations: number; heures: number; potentiels: number[] }>()
  for (const r of retenues) {
    const dejaCitees = new Set<string>()
    for (const t of r.contenu.tasks) {
      const connue = t.id === ID_TACHE_LIBRE ? undefined : libelles.get(t.id)
      const id = connue === undefined ? ID_TACHE_LIBRE : t.id
      const groupe = groupes.get(id) ?? { label: connue ?? LIBELLE_AUTRES_TACHES, citations: 0, heures: 0, potentiels: [] }
      // Une citation par personne, même si elle a décrit plusieurs tâches libres.
      if (!dejaCitees.has(id)) groupe.citations++
      dejaCitees.add(id)
      groupe.heures += t.hours
      groupe.potentiels.push(t.potential)
      groupes.set(id, groupe)
    }
  }
  return [...groupes.entries()]
    .map(([id, g]) => ({ id, label: g.label, citations: g.citations, heures: g.heures, potentielMoyen: moyenne(g.potentiels) }))
    .sort((a, b) => b.heures - a.heures || a.label.localeCompare(b.label, 'fr'))
    .slice(0, TACHES_AFFICHEES)
}

/** Tout ce que les deux vues partagent : uniquement des agrégats. */
function agreger(retenues: LigneReponse[], catalogue: Catalogue): Omit<SyntheseDirection, 'departements'> {
  const taches = retenues.flatMap((r) => r.contenu.tasks)
  const heuresParAn = somme(taches.map((t) => t.hours))
  const interets = INTERETS.map((i) => ({ id: i.id, label: catalogue.interets_libelles[i.id] ?? i.label }))
  const enListe = (libelles: readonly string[]) => libelles.map((l) => ({ id: l, label: l }))
  return {
    repondants: retenues.length,
    heuresParAn,
    jours: joursDeTravail(heuresParAn),
    potentielMoyen: moyenne(taches.map((t) => t.potential)),
    tachesFortPotentiel: taches.filter((t) => t.potential >= SEUIL_FORT_POTENTIEL).length,
    taches: tachesPesantes(retenues, catalogue),
    difficultes: heuresParEntree(taches, 'pain', DIFFICULTES),
    sources: heuresParEntree(taches, 'source', SOURCES),
    interets: personnesParEntree(retenues, (r) => r.contenu.interests, interets),
    formats: personnesParEntree(retenues, (r) => r.contenu.formatPref, enListe(FORMATS)),
    freins: personnesParEntree(retenues, (r) => r.contenu.brakes, enListe(FREINS)),
    niveaux: personnesParEntree(retenues, (r) => [String(r.contenu.level)], NIVEAUX_IA.map((n) => ({ id: String(n.id), label: n.label }))),
  }
}

const ligneDepartement = (id: string, label: string, effectif: number | null, reponses: LigneReponse[]): LigneDepartement => ({
  id, label, repondants: reponses.length, effectif, heures: somme(reponses.map(heuresDe)),
})

const departementsFiche = (retenues: LigneReponse[], fiche: Fiche) =>
  fiche.departements.map((d) => ligneDepartement(d.id, d.label, d.effectif, retenues.filter((r) => r.departement_id === d.id)))

/**
 * Départements montrés à la direction. WHY: sous 3 répondants, une ligne décrirait presque une
 * personne. Ces départements, les réponses « Autre » et celles d'un département inconnu sont
 * fondus dans « Autres services », ligne elle-même masquée sous 3 répondants.
 */
function departementsDirection(retenues: LigneReponse[], fiche: Fiche): LigneDepartement[] {
  const affiches = departementsFiche(retenues, fiche).filter((d) => d.repondants >= SEUIL_REPONDANTS)
  const idsAffiches = new Set(affiches.map((d) => d.id))
  const fondues = retenues.filter((r) => !idsAffiches.has(r.departement_id))
  if (fondues.length < SEUIL_REPONDANTS) return affiches
  return [...affiches, ligneDepartement(ID_AUTRES_SERVICES, LIBELLE_AUTRES_SERVICES, null, fondues)]
}

/** Départements pour l'équipe : ceux de la fiche, puis une ligne par libellé « Autre » normalisé. */
function departementsStudia(retenues: LigneReponse[], fiche: Fiche): LigneDepartement[] {
  const connus = new Set(fiche.departements.map((d) => d.id))
  const parLibelle = new Map<string, LigneReponse[]>()
  for (const r of retenues) {
    if (connus.has(r.departement_id)) continue
    const libre = r.departement_libre ?? ''
    parLibelle.set(libre, [...(parLibelle.get(libre) ?? []), r])
  }
  const autres = [...parLibelle.entries()].map(([libre, reponses]) =>
    ligneDepartement(`${ID_DEPARTEMENT_AUTRE}:${libre}`, libre ? `Autre : ${libre}` : 'Autre', null, reponses),
  )
  return [...departementsFiche(retenues, fiche), ...autres]
}

interface ReglePiste { id: PisteId; label: string; souhaits: SouhaitId[]; difficultes: DifficulteId[]; sources: SourceId[] }

/** Une tâche déclenche une piste dès qu'elle porte l'un de ses souhaits, difficultés ou sources. */
const REGLES_PISTES: ReglePiste[] = [
  { id: 'collecte', label: 'Collecte et consolidation', souhaits: ['rassembler'], difficultes: ['ressaisir', 'rassembler'], sources: ['papier'] },
  { id: 'redaction', label: 'Rédaction assistée', souhaits: ['premier_jet'], difficultes: ['rediger'], sources: [] },
  { id: 'analyse', label: 'Calculs et analyse', souhaits: ['calculs'], difficultes: ['calculer'], sources: [] },
  { id: 'alertes', label: 'Alertes et suivi', souhaits: ['alerter'], difficultes: [], sources: [] },
  { id: 'diffusion', label: 'Diffusion et collaboration', souhaits: ['diffuser'], difficultes: ['diffuser'], sources: [] },
  { id: 'recherche', label: "Recherche d'information", souhaits: ['retrouver'], difficultes: ['retrouver'], sources: [] },
]

const declenche = (regle: ReglePiste, t: TacheValidee) =>
  regle.souhaits.some((s) => t.wish.includes(s)) ||
  regle.difficultes.some((d) => t.pain.includes(d)) ||
  regle.sources.some((s) => t.source.includes(s))

function pistes(taches: TacheValidee[]): SyntheseStudia['pistes'] {
  return REGLES_PISTES.map((regle) => {
    const concernees = taches.filter((t) => declenche(regle, t))
    return { id: regle.id, label: regle.label, heures: somme(concernees.map((t) => t.hours)), taches: concernees.length }
  })
    .filter((p) => p.taches > 0)
    .sort((a, b) => b.heures - a.heures)
}

function casCandidats(retenues: LigneReponse[], fiche: Fiche): SyntheseStudia['casCandidats'] {
  const libelles = new Map(fiche.departements.map((d) => [d.id, d.label]))
  const departement = (r: LigneReponse) => {
    const libre = r.contenu.deptLibre || r.departement_libre
    return libelles.get(r.departement_id) ?? (libre ? `Autre : ${libre}` : 'Autre')
  }
  return retenues
    .flatMap((r) =>
      r.contenu.tasks.map((t) => ({
        label: t.label, custom: t.custom === true, departement: departement(r), fonction: r.contenu.fonction,
        heures: t.hours, potentiel: t.potential, ideal: typeof t.ideal === 'string' ? t.ideal : '',
      })),
    )
    .sort((a, b) => b.heures * b.potentiel - a.heures * a.potentiel)
    .slice(0, CAS_AFFICHES)
}

/**
 * Synthèse montrée au gérant : des agrégats seulement. Null sous 3 réponses cohérentes.
 *
 * @example
 * const synthese = synthesePourDirection(reponses, diagnostic.fiche, catalogue)
 * if (!synthese) afficher('Pas encore assez de réponses pour une synthèse (3 au minimum).')
 */
export function synthesePourDirection(reponses: LigneReponse[], fiche: Fiche, catalogue: Catalogue): SyntheseDirection | null {
  const retenues = retenir(reponses)
  if (retenues.length < SEUIL_REPONDANTS) return null
  return { ...agreger(retenues, catalogue), departements: departementsDirection(retenues, fiche) }
}

/**
 * Synthèse complète pour l'équipe Studia : agrégats sans fusion des départements, pistes de
 * solution, cas candidats pour l'atelier, questions posées et nombre de réponses écartées.
 *
 * @example
 * const synthese = synthesePourStudia(reponses, diagnostic.fiche, catalogue)
 * const propositions = proposerFormations(synthese)
 */
export function synthesePourStudia(reponses: LigneReponse[], fiche: Fiche, catalogue: Catalogue): SyntheseStudia {
  const retenues = retenir(reponses)
  return {
    ...agreger(retenues, catalogue),
    departements: departementsStudia(retenues, fiche),
    incoherentes: reponses.length - retenues.length,
    pistes: pistes(retenues.flatMap((r) => r.contenu.tasks)),
    casCandidats: casCandidats(retenues, fiche),
    questions: retenues.map((r) => r.contenu.question.trim()).filter((q) => q !== ''),
  }
}
