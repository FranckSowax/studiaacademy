import type { BADGES, libellePotentiel } from './baremes'
import type { DifficulteId, DureeId, FormeId, FREINS, FrequenceId } from './referentiels'

/**
 * Textes fixes du bilan personnel du questionnaire.
 * WHY: aucun texte ne nomme une solution ni ne promet un gain — l'effet de surprise est gardé
 * pour l'atelier. `bilan-detaille.test.ts` le vérifie sur `TEXTES_FIXES` : tout nouveau texte
 * du bilan doit vivre ici pour être couvert.
 */

type BadgeId = keyof typeof BADGES
type Frein = (typeof FREINS)[number]
type Potentiel = ReturnType<typeof libellePotentiel>

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`
/** Unités précédées d'une espace insécable : un nombre n'est jamais séparé de son unité. */
const H = ' h'
const POURCENT = ' %'
/** Entre guillemets français, avec leurs espaces insécables. */
export const citation = (texte: string) => `« ${texte} »`

export const TITRES = {
  represente: 'Ce que cela représente',
  taches: 'Vos tâches, de la plus prometteuse à la moins prometteuse',
  tache: 'Votre tâche en détail',
  lecture: 'Notre lecture',
  recurrences: 'Ce qui revient dans vos tâches',
  difficultes: 'Ce qui vous coûte le plus',
  souhaits: 'Ce que vous aimeriez le plus souvent',
  depart: 'Votre point de départ',
  compte: 'Ce qui compte pour vous',
  interets: 'Les sujets que vous voulez approfondir',
  formats: 'Les formats qui vous conviennent',
  freins: 'Ce qui pourrait vous freiner',
  suite: 'Et maintenant ?',
} as const

export const RUBRIQUES = {
  pain: 'Pourquoi elle pèse',
  source: "D'où vient l'information",
  format: 'Forme du résultat',
  audience: 'Pour qui',
  wish: 'Ce que vous aimeriez',
  ideal: 'Votre résultat idéal',
} as const

export const EXPLICATIONS_BADGE: Record<BadgeId, string> = {
  pionnier: "Vous avez déjà pris de l'avance : votre expérience sera précieuse pour vos collègues.",
  gisement: "Vos tâches répétitives pèsent lourd dans votre année : c'est là qu'il y a le plus de temps à regagner.",
  explorateur: 'Vous avez déjà fait vos premiers essais : il reste à les relier à vos tâches de tous les jours.',
  pret: "Vous partez d'une page blanche : c'est une bonne position pour prendre de bonnes habitudes dès le départ.",
}

export const TEMPS = {
  parAn: (heures: number) => `${heures}${H} par an`,
  jours: (jours: number) => (jours < 1 ? "moins d'une journée de travail" : `environ ${pluriel(jours, 'jour')} de travail`),
  /** `heures` : déjà arrondi à la demi-heure et écrit à la française (« 3,5 ») ; null en dessous. */
  parSemaine: (heures: string | null) => (heures === null ? "moins d'une demi-heure" : `environ ${heures}${H}`),
  part: (pourcent: number) => (pourcent < 1 ? `moins de 1${POURCENT}` : `${pourcent}${POURCENT}`),
}

export const REPERES = {
  semaine: { libelle: 'Chaque semaine', detail: (semaines: number) => `en moyenne, sur ${semaines} semaines travaillées` },
  annee: { libelle: "Part d'une année de travail", detail: (heures: number) => `sur la base de ${heures.toLocaleString('fr-FR')}${H} de travail par an` },
  accessible: {
    libelle: 'Le temps le plus accessible',
    detail: (taches: number) =>
      `C'est le temps de ${taches > 1 ? `vos ${taches} tâches` : 'votre tâche'} au potentiel le plus net : celui sur lequel il y a le plus à regagner.`,
    aucunValeur: 'À préciser ensemble',
    aucunDetail: (taches: number) =>
      `${taches > 1 ? 'Aucune de vos tâches ne ressort nettement' : 'Votre tâche ne ressort pas nettement'} pour l'instant : nous regarderons ensemble ce qui peut être allégé.`,
  },
}

/** « Notre lecture » : chaque fragment est une proposition relative qui complète « Une tâche ». */
export const LECTURE = {
  debut: 'Une tâche',
  frequence: {
    plusieurs: 'que vous faites plusieurs fois par jour',
    jour: 'que vous faites chaque jour',
    semaine: 'qui revient chaque semaine',
    mois: 'qui revient chaque mois',
  } satisfies Record<FrequenceId, string>,
  /** Seules les durées longues sont relevées. */
  duree: {
    d90: "qui vous occupe plus d'une heure à chaque fois",
    d150: 'qui vous occupe plus de deux heures à chaque fois',
  } as Partial<Record<DureeId, string>>,
  forme: {
    toujours: 'dont le résultat a toujours la même forme',
    souvent: 'dont le résultat a souvent la même forme',
  } as Partial<Record<FormeId, string>>,
  difficulte: {
    rassembler: "où il faut d'abord rassembler les informations",
    ressaisir: 'qui vous oblige à recopier',
    calculer: 'qui passe par des calculs',
    rediger: 'qui vous demande de rédiger ou de mettre en forme',
    verifier: "qu'il faut vérifier et corriger",
    diffuser: "qu'il faut ensuite diffuser ou relancer",
    retrouver: 'où vous devez retrouver une information',
  } satisfies Record<DifficulteId, string>,
  conclusion: {
    'Fort potentiel': "c'est le profil des tâches où l'on regagne le plus de temps.",
    'Bon potentiel': 'il y a du temps à regagner ici.',
    'Potentiel à explorer': 'nous verrons ensemble ce qui peut être allégé.',
  } satisfies Record<Potentiel, string>,
  varie: 'Le résultat change à chaque fois : nous regarderons ensemble la partie qui se répète vraiment.',
  source: {
    numerique: { constat: "L'information existe déjà sous forme numérique", suite: "c'est un bon point de départ." },
    papier: { constat: "L'information est encore sur papier", suite: 'nous regarderons ce passage de près.' },
    oral: { constat: "L'information passe encore par l'oral ou la mémoire", suite: 'nous regarderons ce passage de près.' },
    papierEtOral: { constat: "L'information est encore sur papier ou à l'oral", suite: 'nous regarderons ce passage de près.' },
    mixte: { constat: "Une partie seulement de l'information est déjà numérique", suite: "nous regarderons d'où vient le reste." },
  },
  souhait: { seul: 'Vous avez dit ce que vous aimeriez', ajoute: 'vous avez dit ce que vous aimeriez', suite: 'nous partirons de là.' },
}

export const RECURRENCES = {
  difficulte: (taches: number) => `dans ${pluriel(taches, 'tâche')}`,
  souhait: (taches: number) => `pour ${pluriel(taches, 'tâche')}`,
  /** Texte lu à la place de la barre. */
  barre: (heures: number, total: number) => `${heures}${H} par an sur ${total}`,
}

export const JAUGE = {
  libelle: 'Potentiel',
  valeur: (potentiel: number, libelle: string) => `${libelle} · ${potentiel} sur 100`,
  moyen: (potentiel: number) => `Potentiel moyen : ${potentiel} sur 100`,
}

/** Seul endroit où la formule du questionnaire (écran « Votre profil ») peut être reprise. */
export const PHRASE_NIVEAU_PERMISE = "outils d'intelligence artificielle"

export const MESSAGES_NIVEAU: Record<number, string> = {
  0: `Vous n'avez encore jamais essayé les ${PHRASE_NIVEAU_PERMISE}. Aucun souci : l'atelier part de zéro, à partir de tâches comme les vôtres.`,
  1: `Vous avez testé une ou deux fois les ${PHRASE_NIVEAU_PERMISE}. Le premier pas est fait : nous irons plus loin, sur vos tâches à vous.`,
  2: `Vous utilisez de temps en temps les ${PHRASE_NIVEAU_PERMISE}. Vous avez déjà des repères : l'atelier vous aidera à en faire une habitude utile.`,
  3: `Vous utilisez régulièrement les ${PHRASE_NIVEAU_PERMISE}. Votre expérience comptera : vous pourrez aider vos collègues à avancer.`,
}

export const REPONSES_FREINS: Record<Frein, string> = {
  'Je ne sais pas par où commencer': "Vous venez de commencer : repérer vos tâches répétitives est la première étape, et l'atelier partira de là.",
  'Peur de faire des erreurs': "C'est une prudence utile : pendant l'atelier, on s'exerce sur des cas sans enjeu et on apprend à vérifier le résultat.",
  'Confidentialité des données':
    "Vos réponses individuelles restent confidentielles, et le sujet sera traité pendant l'atelier : ce que l'on peut partager, et ce que l'on garde pour soi.",
  'Manque de temps': "C'est justement le sujet : l'atelier part de tâches réelles comme les vôtres, pas d'exercices éloignés de votre travail.",
  'Équipement ou connexion': "C'est noté : ce frein figure dans la synthèse de votre entreprise, pour qu'il soit connu avant l'atelier.",
  "Je n'en vois pas encore l'intérêt": "C'est une réaction saine : vous jugerez sur pièces, à partir de tâches réelles comme les vôtres.",
}

export const SUITE = {
  synthese:
    'Vos réponses anonymes rejoignent la synthèse de votre entreprise. Seules des synthèses par département sont transmises à la direction.',
  atelier: "L'atelier partira de tâches réelles, comme les vôtres.",
  conseil: (label: string) =>
    `D'ici là, pendant une semaine, notez chaque fois que vous faites ${citation(label)} : combien de temps, et ce qui vous a ralenti.`,
  conseilSansTache: "D'ici là, pendant une semaine, notez vos tâches qui reviennent : combien de temps, et ce qui vous a ralenti.",
  question: "Votre question sera reprise pendant l'atelier.",
}

/** Toutes les chaînes d'une table ; un gabarit est évalué avec des valeurs d'exemple (1 puis 2). */
function aPlat(v: unknown): string[] {
  if (typeof v === 'string') return [v]
  if (typeof v === 'function') return [1, 2].flatMap((n) => aPlat((v as (...a: unknown[]) => unknown)(n, 'x')))
  if (typeof v === 'object' && v !== null) return Object.values(v).flatMap(aPlat)
  return []
}

/** Tous les textes fixes du bilan, pour le test « aucune solution nommée ». */
export const TEXTES_FIXES: string[] = [
  TITRES, RUBRIQUES, EXPLICATIONS_BADGE, TEMPS, REPERES, LECTURE, RECURRENCES, JAUGE, MESSAGES_NIVEAU, REPONSES_FREINS, SUITE,
].flatMap(aPlat)
