import { heuresParAn, joursDeTravail, libellePotentiel, potentiel } from './baremes'
import {
  citation, EXPLICATIONS_BADGE, JAUGE, LECTURE, MESSAGES_NIVEAU, RECURRENCES, REPERES, REPONSES_FREINS, RUBRIQUES, SUITE, TEMPS,
} from './bilan-messages'
import { bilan, type EtatQuestionnaire, type TacheSaisie } from './questionnaire'
import { DESTINATAIRES, DIFFICULTES, DUREES, FORMATS, FORMES, FREINS, FREQUENCES, INTERETS, NIVEAUX_IA, SOUHAITS, SOURCES } from './referentiels'

/**
 * Bilan personnel détaillé du questionnaire. Module pur : tout ce que l'écran affiche (nombres
 * et textes) est calculé ici, à partir des seules réponses de la personne et des barèmes.
 */

/** Semaines travaillées dans l'année, pour ramener des heures par an à la semaine. */
export const SEMAINES_TRAVAILLEES = 46
/** Heures d'une année de travail, pour exprimer un total en part d'année. */
export const HEURES_ANNEE_TRAVAIL = 1600
/** « Notre lecture » : la fréquence, puis au plus deux autres traits. */
const TRAITS_MAX = 3

/** Heures par semaine, arrondies à la demi-heure. @example heuresParSemaine(153) // 3.5 */
export const heuresParSemaine = (heuresAnnuelles: number) => Math.round((heuresAnnuelles / SEMAINES_TRAVAILLEES) * 2) / 2

/** Part d'une année de travail, en %, plafonnée à 100. @example partAnnee(153) // 10 */
export const partAnnee = (heuresAnnuelles: number) => Math.min(100, Math.round((heuresAnnuelles / HEURES_ANNEE_TRAVAIL) * 100))

export interface Repere {
  libelle: string
  valeur: string
  detail: string
}

export interface RubriqueTache {
  titre: string
  elements: string[]
  /** Vrai pour la phrase saisie par la personne, déjà entre guillemets. */
  citation: boolean
}

export interface TacheDetaillee {
  rang: number
  label: string
  heures: number
  /** @example '84 h par an · environ 11 jours de travail' */
  temps: string
  /** @example 'Chaque jour ou chaque poste · 15 à 30 min' */
  rythme: string
  potentiel: number
  libellePotentiel: ReturnType<typeof libellePotentiel>
  /** Valeur de la jauge en toutes lettres. */
  potentielTexte: string
  rubriques: RubriqueTache[]
  lecture: string
}

export interface DifficulteRecurrente {
  label: string
  heures: number
  /** Part du total d'heures, de 0 à 100 : longueur de la barre. */
  part: number
  temps: string
  detail: string
  /** Texte lu à la place de la barre. */
  barre: string
}

export interface BilanDetaille {
  entete: { badge: string; explication: string; totalHeures: number; total: string; jours: string; potentielMoyen: number; potentielTexte: string }
  represente: { heuresAccessibles: number; reperes: Repere[] }
  taches: TacheDetaillee[]
  recurrences: { difficultes: DifficulteRecurrente[]; souhaits: { label: string; detail: string }[] } | null
  depart: { niveau: string; message: string }
  compte: { interets: string[]; formats: string[] } | null
  freins: { frein: string; reponse: string }[]
  suite: { etapes: string[]; question: string | null }
}

const nonNul = <T>(v: T | null | undefined): v is T => v !== null && v !== undefined
const enFrancais = (n: number) => String(n).replace('.', ',')
/** Libellés des entrées cochées, dans l'ordre du référentiel ; un identifiant inconnu est écarté. */
const libelles = (referentiel: readonly { id: string; label: string }[], coches: readonly string[]) =>
  referentiel.filter((e) => coches.includes(e.id)).map((e) => e.label)

/** « a », « a et b », « a, b et c ». */
function enumerer(elements: string[]): string {
  if (elements.length <= 1) return elements.join('')
  return `${elements.slice(0, -1).join(', ')} et ${elements[elements.length - 1]}`
}

/** Seconde phrase de la lecture : résultat variable, sinon origine de l'information et souhait exprimé. */
function lectureComplement(t: TacheSaisie): string | null {
  if (t.format === 'varie') return LECTURE.varie
  const natures = new Set(SOURCES.filter((s) => t.source.includes(s.id)).map((s) => s.nature))
  const numerique = natures.has('numerique')
  const surPapier = t.source.includes('papier')
  const aLOral = t.source.includes('oral')
  const cle =
    numerique && natures.has('papier') ? 'mixte'
    : numerique ? 'numerique'
    : surPapier && aLOral ? 'papierEtOral'
    : surPapier ? 'papier'
    : aLOral ? 'oral'
    : null
  const souhait = t.wish.length > 0
  if (!cle) return souhait ? `${LECTURE.souhait.seul} : ${LECTURE.souhait.suite}` : null
  const source = LECTURE.source[cle]
  return souhait ? `${source.constat} et ${LECTURE.souhait.ajoute} : ${LECTURE.souhait.suite}` : `${source.constat} : ${source.suite}`
}

/**
 * « Notre lecture » d'une tâche : une à deux phrases qui expliquent son potentiel par les
 * réponses données. Chaîne vide tant que fréquence et durée manquent.
 * WHY: la première phrase ne garde que la fréquence et les deux traits qui pèsent le plus dans
 * le barème (durée longue, forme du résultat, difficultés) — au-delà, elle devient illisible.
 *
 * @example
 * lectureTache({ ...tache, freq: 'mois', dur: 'd10' }) // 'Une tâche qui revient chaque mois : nous verrons ensemble ce qui peut être allégé.'
 */
export function lectureTache(t: TacheSaisie): string {
  const indice = potentiel(t)
  if (indice === null || !t.freq) return ''
  const duree = DUREES.find((d) => d.id === t.dur)
  const forme = FORMES.find((f) => f.id === t.format)
  const texteDuree = duree && LECTURE.duree[duree.id]
  const texteForme = forme && LECTURE.forme[forme.id]
  // Ordre d'affichage : durée, forme, puis difficultés dans l'ordre du référentiel.
  const candidats = [
    duree && texteDuree ? { texte: texteDuree, points: duree.points as number } : null,
    forme && texteForme ? { texte: texteForme, points: forme.points as number } : null,
    ...DIFFICULTES.filter((d) => t.pain.includes(d.id)).map((d) => ({ texte: LECTURE.difficulte[d.id] as string, points: d.points as number })),
  ].filter(nonNul)
  const retenus = new Set([...candidats].sort((a, b) => b.points - a.points).slice(0, TRAITS_MAX - 1))
  const traits = [LECTURE.frequence[t.freq], ...candidats.filter((c) => retenus.has(c)).map((c) => c.texte)]
  const phrase = `${LECTURE.debut} ${enumerer(traits)} : ${LECTURE.conclusion[libellePotentiel(indice)]}`
  const complement = lectureComplement(t)
  return complement ? `${phrase} ${complement}` : phrase
}

function rubriques(t: TacheSaisie): RubriqueTache[] {
  const ideal = t.ideal.trim()
  const toutes: RubriqueTache[] = [
    { titre: RUBRIQUES.pain, elements: libelles(DIFFICULTES, t.pain), citation: false },
    { titre: RUBRIQUES.source, elements: libelles(SOURCES, t.source), citation: false },
    { titre: RUBRIQUES.format, elements: libelles(FORMES, t.format ? [t.format] : []), citation: false },
    { titre: RUBRIQUES.audience, elements: libelles(DESTINATAIRES, t.audience), citation: false },
    { titre: RUBRIQUES.wish, elements: libelles(SOUHAITS, t.wish), citation: false },
    { titre: RUBRIQUES.ideal, elements: ideal ? [citation(ideal)] : [], citation: true },
  ]
  return toutes.filter((r) => r.elements.length > 0)
}

interface TacheClassee {
  source: TacheSaisie
  heures: number
  potentiel: number
}

/**
 * Les tâches dans l'ordre de `bilan()`, chacune avec ses réponses.
 * WHY: `bilan()` ne rend que libellé, heures et potentiel ; on retrouve la saisie par ces trois
 * valeurs plutôt que de recopier ici sa règle de classement.
 */
function classer(e: EtatQuestionnaire, classement: ReturnType<typeof bilan>['taches']): TacheClassee[] {
  const restantes = e.taches.filter((t) => t.freq && t.dur)
  return classement.flatMap((c) => {
    const i = restantes.findIndex((t) => t.label === c.label && heuresParAn(t.freq!, t.dur!) === c.heures && (potentiel(t) ?? 0) === c.potentiel)
    return i < 0 ? [] : [{ source: restantes.splice(i, 1)[0], heures: c.heures, potentiel: c.potentiel }]
  })
}

function detaillerTache({ source: t, heures, potentiel: indice }: TacheClassee, index: number): TacheDetaillee {
  const libelle = libellePotentiel(indice)
  return {
    rang: index + 1,
    label: t.label,
    heures,
    temps: `${TEMPS.parAn(heures)} · ${TEMPS.jours(joursDeTravail(heures))}`,
    rythme: [...libelles(FREQUENCES, [t.freq ?? '']), ...libelles(DUREES, [t.dur ?? ''])].join(' · '),
    potentiel: indice,
    libellePotentiel: libelle,
    potentielTexte: JAUGE.valeur(indice, libelle),
    rubriques: rubriques(t),
    lecture: lectureTache(t),
  }
}

function recurrences(taches: TacheClassee[], totalHeures: number): BilanDetaille['recurrences'] {
  const difficultes: DifficulteRecurrente[] = DIFFICULTES.map((d) => {
    const concernees = taches.filter((t) => t.source.pain.includes(d.id))
    return { label: d.label, nombre: concernees.length, heures: concernees.reduce((s, t) => s + t.heures, 0) }
  })
    .filter((d) => d.nombre > 0)
    .sort((a, b) => b.heures - a.heures)
    .map((d) => ({
      label: d.label,
      heures: d.heures,
      part: totalHeures > 0 ? Math.round((100 * d.heures) / totalHeures) : 0,
      temps: TEMPS.parAn(d.heures),
      detail: RECURRENCES.difficulte(d.nombre),
      barre: RECURRENCES.barre(d.heures, totalHeures),
    }))
  const souhaits = SOUHAITS.map((s) => ({ label: s.label, nombre: taches.filter((t) => t.source.wish.includes(s.id)).length }))
    .filter((s) => s.nombre > 0)
    .sort((a, b) => b.nombre - a.nombre)
    .map((s) => ({ label: s.label, detail: RECURRENCES.souhait(s.nombre) }))
  // Deux tâches sans difficulté ni souhait : rien à montrer.
  return difficultes.length > 0 || (taches.length >= 2 && souhaits.length > 0) ? { difficultes, souhaits } : null
}

function reperes(totalHeures: number, taches: number, tachesAccessibles: number, heuresAccessibles: number): Repere[] {
  const semaine = heuresParSemaine(totalHeures)
  return [
    { libelle: REPERES.semaine.libelle, valeur: TEMPS.parSemaine(semaine > 0 ? enFrancais(semaine) : null), detail: REPERES.semaine.detail(SEMAINES_TRAVAILLEES) },
    { libelle: REPERES.annee.libelle, valeur: TEMPS.part(partAnnee(totalHeures)), detail: REPERES.annee.detail(HEURES_ANNEE_TRAVAIL) },
    tachesAccessibles > 0
      ? { libelle: REPERES.accessible.libelle, valeur: TEMPS.parAn(heuresAccessibles), detail: REPERES.accessible.detail(tachesAccessibles) }
      : { libelle: REPERES.accessible.libelle, valeur: REPERES.accessible.aucunValeur, detail: REPERES.accessible.aucunDetail(taches) },
  ]
}

/**
 * Bilan personnel détaillé, prêt à afficher. `interetsLibelles` : libellés des centres
 * d'intérêt adaptés au secteur de l'entreprise (`QuestionnairePublic.interetsLibelles`).
 *
 * @example
 * const b = bilanDetaille(etat, questionnaire.interetsLibelles)
 * b.taches[0].lecture // 'Une tâche que vous faites chaque jour… : il y a du temps à regagner ici.'
 */
export function bilanDetaille(e: EtatQuestionnaire, interetsLibelles: Record<string, string>): BilanDetaille {
  const b = bilan(e)
  const taches = classer(e, b.taches)
  // Même seuil que le libellé « Bon potentiel » des barèmes.
  const accessibles = taches.filter((t) => libellePotentiel(t.potentiel) !== 'Potentiel à explorer')
  const heuresAccessibles = accessibles.reduce((s, t) => s + t.heures, 0)
  const niveau = NIVEAUX_IA.find((n) => n.id === e.level) ?? NIVEAUX_IA[0]
  const interets = INTERETS.filter((i) => e.interests.includes(i.id)).map((i) => interetsLibelles[i.id] ?? i.label)
  const formats = FORMATS.filter((f) => e.formatPref.includes(f))
  const premiere = taches[0]?.source.label.trim()

  return {
    entete: {
      badge: b.badge.label,
      explication: EXPLICATIONS_BADGE[b.badge.id],
      totalHeures: b.totalHeures,
      total: TEMPS.parAn(b.totalHeures),
      jours: TEMPS.jours(b.jours),
      potentielMoyen: b.potentielMoyen,
      potentielTexte: JAUGE.moyen(b.potentielMoyen),
    },
    represente: { heuresAccessibles, reperes: reperes(b.totalHeures, taches.length, accessibles.length, heuresAccessibles) },
    taches: taches.map(detaillerTache),
    recurrences: recurrences(taches, b.totalHeures),
    depart: { niveau: niveau.label, message: MESSAGES_NIVEAU[niveau.id] },
    compte: interets.length > 0 || formats.length > 0 ? { interets, formats } : null,
    freins: FREINS.filter((f) => e.brakes.includes(f)).map((f) => ({ frein: f, reponse: REPONSES_FREINS[f] })),
    suite: {
      etapes: [SUITE.synthese, SUITE.atelier, premiere ? SUITE.conseil(premiere) : SUITE.conseilSansTache],
      question: e.question.trim() ? SUITE.question : null,
    },
  }
}
