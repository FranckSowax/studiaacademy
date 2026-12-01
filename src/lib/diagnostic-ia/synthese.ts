import { joursDeTravail } from './baremes'
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import {
  DIFFICULTES, FORMATS, FREINS, INTERETS, NIVEAUX_IA, SOURCES,
  type DifficulteId, type PisteId, type SouhaitId, type SourceId,
} from './referentiels'
import type { TacheValidee } from './reponse'
import { libelleDepartement, type LigneReponse } from './reponses-lecture'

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
// WHY: écrits ici et non importés de reponse.ts ou fiche.ts, qui chargent Zod : ce module ne
// charge ni Zod ni la base. Mêmes valeurs que TACHE_LIBRE et DEPARTEMENT_AUTRE.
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
  /** Direction : tâches citées par 3 personnes au moins, puis « Autres tâches ». Studia : les 10 premières par heures. */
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

/**
 * Nombre de répondants sous lequel une ligne est retirée. WHY: la direction ne voit aucune ligne
 * portée par moins de 3 personnes ; l'équipe Studia garde tout le détail pour préparer l'atelier.
 */
const SEUIL_STUDIA = 1

/** La plus forte valeur d'abord ; à égalité, l'ordre du référentiel est gardé. */
const classer = (lignes: LigneComptee[]) => [...lignes].sort((a, b) => b.valeur - a.valeur)

/**
 * Heures des tâches qui citent chaque entrée du référentiel. Une entrée n'est gardée que si
 * `seuil` répondants distincts au moins y contribuent : des heures seules ne disent pas combien
 * de personnes sont derrière.
 */
function heuresParEntree(
  retenues: LigneReponse[],
  champ: 'pain' | 'source',
  referentiel: readonly { id: string; label: string }[],
  seuil: number,
): LigneComptee[] {
  const cite = (t: TacheValidee, id: string) => (t[champ] as readonly string[]).includes(id)
  const lignes: LigneComptee[] = []
  for (const e of referentiel) {
    const contributeurs = retenues.filter((r) => r.contenu.tasks.some((t) => cite(t, e.id)))
    const valeur = somme(contributeurs.flatMap((r) => r.contenu.tasks.filter((t) => cite(t, e.id)).map((t) => t.hours)))
    if (valeur > 0 && contributeurs.length >= seuil) lignes.push({ id: e.id, label: e.label, valeur })
  }
  return classer(lignes)
}

/** Nombre de personnes qui citent chaque entrée ; sous `seuil` personnes, la ligne est retirée. */
function personnesParEntree(
  retenues: LigneReponse[],
  citees: (r: LigneReponse) => readonly string[],
  entrees: readonly { id: string; label: string }[],
  seuil: number,
): LigneComptee[] {
  return classer(
    entrees.map((e) => ({ ...e, valeur: retenues.filter((r) => citees(r).includes(e.id)).length })).filter((l) => l.valeur >= seuil),
  )
}

/** `repondants` : rangs des réponses qui citent la tâche — une personne ne compte qu'une fois. */
interface GroupeTaches { id: string; label: string; repondants: Set<number>; heures: number; potentiels: number[] }

/**
 * Tâches regroupées par identifiant du catalogue. WHY: le libellé vient toujours du catalogue ;
 * une tâche libre non rattachée, ou d'identifiant inconnu, tombe sous « Autres tâches » — les
 * mots de l'employé ne sont jamais repris ici.
 */
function grouperTaches(retenues: LigneReponse[], catalogue: Catalogue): GroupeTaches[] {
  const libelles = new Map(catalogue.taches.map((t) => [t.id, t.label]))
  const groupes = new Map<string, GroupeTaches>()
  retenues.forEach((r, rang) => {
    for (const t of r.contenu.tasks) {
      const connue = t.id === ID_TACHE_LIBRE ? undefined : libelles.get(t.id)
      const id = connue === undefined ? ID_TACHE_LIBRE : t.id
      const groupe = groupes.get(id) ?? { id, label: connue ?? LIBELLE_AUTRES_TACHES, repondants: new Set<number>(), heures: 0, potentiels: [] }
      groupe.repondants.add(rang)
      groupe.heures += t.hours
      groupe.potentiels.push(t.potential)
      groupes.set(id, groupe)
    }
  })
  return [...groupes.values()]
}

const ligneTache = (g: GroupeTaches): LigneTache => ({
  id: g.id, label: g.label, citations: g.repondants.size, heures: g.heures, potentielMoyen: moyenne(g.potentiels),
})
const parPoids = (a: GroupeTaches, b: GroupeTaches) => b.heures - a.heures || a.label.localeCompare(b.label, 'fr')

/** Tâches pour l'équipe : les 10 plus lourdes, quel que soit le nombre de personnes. */
const tachesStudia = (retenues: LigneReponse[], catalogue: Catalogue): LigneTache[] =>
  grouperTaches(retenues, catalogue).sort(parPoids).slice(0, TACHES_AFFICHEES).map(ligneTache)

/**
 * Tâches montrées à la direction : seules sont nommées les tâches du catalogue citées par 3
 * personnes au moins (les 10 plus lourdes). Tout le reste — tâches libres comprises — forme la
 * ligne « Autres tâches », qui compte des personnes distinctes.
 * WHY: un reste porté par 1 ou 2 personnes ne peut être ni affiché, ni simplement masqué — il se
 * retrouverait en soustrayant les lignes du total. La plus petite tâche nommée le rejoint alors :
 * les lignes affichées refont toujours le total des heures.
 */
function tachesDirection(retenues: LigneReponse[], catalogue: Catalogue): LigneTache[] {
  const groupes = grouperTaches(retenues, catalogue)
  const nommable = (g: GroupeTaches) => g.id !== ID_TACHE_LIBRE && g.repondants.size >= SEUIL_REPONDANTS
  const nommables = groupes.filter(nommable).sort(parPoids)
  const nommees = nommables.slice(0, TACHES_AFFICHEES)
  const autres: GroupeTaches = { id: ID_TACHE_LIBRE, label: LIBELLE_AUTRES_TACHES, repondants: new Set<number>(), heures: 0, potentiels: [] }
  const verser = (g: GroupeTaches) => {
    for (const rang of g.repondants) autres.repondants.add(rang)
    autres.heures += g.heures
    autres.potentiels.push(...g.potentiels)
  }
  for (const g of [...groupes.filter((x) => !nommable(x)), ...nommables.slice(TACHES_AFFICHEES)]) verser(g)
  while (autres.repondants.size > 0 && autres.repondants.size < SEUIL_REPONDANTS && nommees.length > 0) {
    const petite = [...nommees].sort((a, b) => a.repondants.size - b.repondants.size || a.heures - b.heures)[0]
    nommees.splice(nommees.indexOf(petite), 1)
    verser(petite)
  }
  return [...nommees.map(ligneTache), ...(autres.repondants.size >= SEUIL_REPONDANTS ? [ligneTache(autres)] : [])]
}

/** Totaux communs aux deux vues, calculés sur tous les répondants retenus. */
function totaliser(retenues: LigneReponse[]) {
  const taches = retenues.flatMap((r) => r.contenu.tasks)
  const heuresParAn = somme(taches.map((t) => t.hours))
  return {
    repondants: retenues.length,
    heuresParAn,
    jours: joursDeTravail(heuresParAn),
    potentielMoyen: moyenne(taches.map((t) => t.potential)),
    tachesFortPotentiel: taches.filter((t) => t.potential >= SEUIL_FORT_POTENTIEL).length,
  }
}

/** Listes comptées ; `seuil` : nombre de répondants sous lequel une ligne est retirée. */
function listesComptees(retenues: LigneReponse[], catalogue: Catalogue, seuil: number) {
  const interets = INTERETS.map((i) => ({ id: i.id, label: catalogue.interets_libelles[i.id] ?? i.label }))
  const enListe = (libelles: readonly string[]) => libelles.map((l) => ({ id: l, label: l }))
  const niveaux = NIVEAUX_IA.map((n) => ({ id: String(n.id), label: n.label }))
  return {
    difficultes: heuresParEntree(retenues, 'pain', DIFFICULTES, seuil),
    sources: heuresParEntree(retenues, 'source', SOURCES, seuil),
    interets: personnesParEntree(retenues, (r) => r.contenu.interests, interets, seuil),
    formats: personnesParEntree(retenues, (r) => r.contenu.formatPref, enListe(FORMATS), seuil),
    freins: personnesParEntree(retenues, (r) => r.contenu.brakes, enListe(FREINS), seuil),
    niveaux: personnesParEntree(retenues, (r) => [String(r.contenu.level)], niveaux, seuil),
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
 * fondus dans « Autres services ».
 * WHY: si « Autres services » ne réunit que 1 ou 2 répondants, le masquer ne suffit pas — ses
 * heures se retrouveraient en soustrayant les lignes du total. Le plus petit département affiché
 * le rejoint donc, jusqu'à 3 répondants. Aucune ligne n'est masquée : la somme des lignes vaut
 * toujours le total des répondants et celui des heures.
 */
function departementsDirection(retenues: LigneReponse[], fiche: Fiche): LigneDepartement[] {
  const affiches = fiche.departements
    .map((d) => ({ d, reponses: retenues.filter((r) => r.departement_id === d.id) }))
    .filter((x) => x.reponses.length >= SEUIL_REPONDANTS)
  const idsAffiches = new Set(affiches.map((x) => x.d.id))
  let fondues = retenues.filter((r) => !idsAffiches.has(r.departement_id))
  while (fondues.length > 0 && fondues.length < SEUIL_REPONDANTS && affiches.length > 0) {
    const heures = (x: (typeof affiches)[number]) => somme(x.reponses.map(heuresDe))
    const petit = [...affiches].sort((a, b) => a.reponses.length - b.reponses.length || heures(a) - heures(b))[0]
    affiches.splice(affiches.indexOf(petit), 1)
    fondues = [...fondues, ...petit.reponses]
  }
  return [
    ...affiches.map((x) => ligneDepartement(x.d.id, x.d.label, x.d.effectif, x.reponses)),
    ...(fondues.length > 0 ? [ligneDepartement(ID_AUTRES_SERVICES, LIBELLE_AUTRES_SERVICES, null, fondues)] : []),
  ]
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
  return retenues
    .flatMap((r) =>
      r.contenu.tasks.map((t) => ({
        label: t.label, custom: t.custom === true, departement: libelleDepartement(r, fiche), fonction: r.contenu.fonction,
        heures: t.hours, potentiel: t.potential, ideal: typeof t.ideal === 'string' ? t.ideal : '',
      })),
    )
    .sort((a, b) => b.heures * b.potentiel - a.heures * a.potentiel)
    .slice(0, CAS_AFFICHES)
}

/**
 * Synthèse montrée au gérant : des agrégats seulement. Null sous 3 réponses cohérentes.
 * WHY: hors des totaux, chaque ligne (département, tâche, choix d'une liste) repose sur 3
 * répondants au moins, et les tableaux en heures ne laissent aucun reste à retrouver par
 * soustraction.
 *
 * @example
 * const synthese = synthesePourDirection(reponses, diagnostic.fiche, catalogue)
 * if (!synthese) afficher('Pas encore assez de réponses pour une synthèse (3 au minimum).')
 */
export function synthesePourDirection(reponses: LigneReponse[], fiche: Fiche, catalogue: Catalogue): SyntheseDirection | null {
  const retenues = retenir(reponses)
  if (retenues.length < SEUIL_REPONDANTS) return null
  return {
    ...totaliser(retenues),
    taches: tachesDirection(retenues, catalogue),
    ...listesComptees(retenues, catalogue, SEUIL_REPONDANTS),
    departements: departementsDirection(retenues, fiche),
  }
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
    ...totaliser(retenues),
    taches: tachesStudia(retenues, catalogue),
    ...listesComptees(retenues, catalogue, SEUIL_STUDIA),
    departements: departementsStudia(retenues, fiche),
    incoherentes: reponses.length - retenues.length,
    pistes: pistes(retenues.flatMap((r) => r.contenu.tasks)),
    casCandidats: casCandidats(retenues, fiche),
    questions: retenues.map((r) => r.contenu.question.trim()).filter((q) => q !== ''),
  }
}
