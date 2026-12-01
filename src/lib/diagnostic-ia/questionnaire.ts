import { badge, heuresParAn, joursDeTravail, potentiel } from './baremes'
import { DUREES, FORMES, FREQUENCES, type DifficulteId, type DureeId, type FormeId, type FrequenceId, type SourceId } from './referentiels'

export const VERSION_SAUVEGARDE = 1
export const TACHES_MAX = 3
/** Longueur minimale du libellé d'une tâche saisie librement. */
export const LIBELLE_LIBRE_MIN = 3
export const cleSauvegarde = (code: string) => `studia-diagnostic:${code}`

export const ETAPES = ['accueil', 'profil', 'taches', 'detail', 'au_dela', 'bilan'] as const
export type Etape = (typeof ETAPES)[number]

export interface TacheSaisie {
  /** Identifiant du catalogue, ou identifiant local pour une tâche libre. */
  id: string
  label: string
  custom: boolean
  freq: FrequenceId | null
  dur: DureeId | null
  source: SourceId[]
  pain: DifficulteId[]
  format: FormeId | null
  audience: string[]
  wish: string[]
  ideal: string
}

export interface EtatQuestionnaire {
  cid: string
  etape: Etape
  /** Tâche en cours à l'écran « détail ». */
  indexTache: number
  dept: string
  deptLibre: string
  famille: string | null
  fonction: string
  level: number | null
  taches: TacheSaisie[]
  interests: string[]
  formatPref: string[]
  brakes: string[]
  question: string
  envoye: boolean
}

export const tacheVide = (id: string, label: string, custom: boolean): TacheSaisie => ({
  id, label, custom, freq: null, dur: null, source: [], pain: [], format: null, audience: [], wish: [], ideal: '',
})

export const etatInitial = (cid: string): EtatQuestionnaire => ({
  cid, etape: 'accueil', indexTache: 0, dept: '', deptLibre: '', famille: null, fonction: '', level: null,
  taches: [], interests: [], formatPref: [], brakes: [], question: '', envoye: false,
})

/** L'écran courant est-il assez rempli pour passer au suivant ? */
export function peutContinuer(e: EtatQuestionnaire, etape: Etape, indexTache = 0): boolean {
  if (etape === 'profil') {
    return Boolean(e.dept) && e.fonction.trim().length >= 2 && e.level !== null && (e.dept !== 'autre' || e.deptLibre.trim().length >= 2)
  }
  if (etape === 'taches') {
    return e.taches.length >= 1 && e.taches.length <= TACHES_MAX && e.taches.every((t) => t.label.trim().length >= 3)
  }
  if (etape === 'detail') {
    const t = e.taches[indexTache]
    return Boolean(t && t.freq && t.dur)
  }
  return true
}

export interface Bilan {
  totalHeures: number
  jours: number
  potentielMoyen: number
  badge: ReturnType<typeof badge>
  taches: { label: string; heures: number; potentiel: number }[]
}

/** Bilan personnel affiché à l'employé : mêmes barèmes que le serveur. */
export function bilan(e: EtatQuestionnaire): Bilan {
  const taches = e.taches
    .filter((t) => t.freq && t.dur)
    .map((t) => ({ label: t.label, heures: heuresParAn(t.freq!, t.dur!), potentiel: potentiel(t) ?? 0 }))
    .sort((a, b) => b.heures * b.potentiel - a.heures * a.potentiel)
  const totalHeures = taches.reduce((s, t) => s + t.heures, 0)
  return {
    totalHeures,
    jours: joursDeTravail(totalHeures),
    potentielMoyen: taches.length ? Math.round(taches.reduce((s, t) => s + t.potentiel, 0) / taches.length) : 0,
    badge: badge(e.level ?? 0, totalHeures),
    taches,
  }
}

/** Corps envoyé à `POST /api/d/<code>/reponses`. Le serveur recalcule heures et potentiel. */
export function construireEnvoi(e: EtatQuestionnaire) {
  return {
    v: 1 as const,
    cid: e.cid,
    dept: e.dept,
    deptLibre: e.deptLibre,
    famille: e.famille,
    fonction: e.fonction.trim(),
    level: e.level ?? 0,
    tasks: e.taches.map((t) => ({
      id: t.custom ? 'libre' : t.id,
      label: t.custom ? t.label.trim() : '',
      freq: t.freq, dur: t.dur, source: t.source, pain: t.pain, format: t.format, audience: t.audience, wish: t.wish, ideal: t.ideal.trim(),
    })),
    interests: e.interests,
    formatPref: e.formatPref,
    brakes: e.brakes,
    question: e.question.trim(),
  }
}

/**
 * Ajoute aux tâches celle qui est tapée dans le champ libre sans avoir été ajoutée.
 * Champ vide ou trop court : les tâches reviennent telles quelles. Plus de place : refus.
 * WHY: au clic sur « Continuer », une tâche tapée ne doit pas être perdue en silence.
 *
 * @example
 * const suite = ajouterSaisieLibre(etat.taches, saisie, `libre-${Date.now()}`)
 * if (!suite.ok) afficher('Vous avez déjà 3 tâches…')
 */
export function ajouterSaisieLibre(taches: TacheSaisie[], saisie: string, id: string): { ok: true; taches: TacheSaisie[] } | { ok: false } {
  const label = saisie.trim()
  if (label.length < LIBELLE_LIBRE_MIN) return { ok: true, taches }
  if (taches.length >= TACHES_MAX) return { ok: false }
  return { ok: true, taches: [...taches, tacheVide(id, label, true)] }
}

export type IssueEnvoi = 'ok' | 'echec' | 'clos' | 'refuse'

/**
 * Ce que vaut la réponse du serveur à un envoi. « clos » (409) et « refuse » (400, 413) sont
 * définitifs ; tout le reste (429, 5xx…) vaut « echec » et peut être retenté.
 */
export function issueEnvoi(statut: number): IssueEnvoi {
  if (statut >= 200 && statut < 300) return 'ok'
  if (statut === 409) return 'clos'
  return statut === 400 || statut === 413 ? 'refuse' : 'echec'
}

/** Écart minimal entre deux relances automatiques de l'envoi (retour du réseau, retour sur l'onglet). */
export const RELANCE_AUTO_MIN_MS = 15_000

/** Temps à attendre avant la prochaine relance automatique ; 0 si elle peut partir tout de suite. */
export function attenteAvantRelance(maintenant: number, dernierEssai: number | null): number {
  if (dernierEssai === null) return 0
  return Math.min(RELANCE_AUTO_MIN_MS, Math.max(0, RELANCE_AUTO_MIN_MS - (maintenant - dernierEssai)))
}

/** Ce que contient la sauvegarde du navigateur : une saisie en cours, ou la seule trace d'un envoi réussi. */
export type Sauvegarde = { type: 'en_cours'; etat: EtatQuestionnaire } | { type: 'envoye'; cid: string }

/**
 * Texte à ranger dans le navigateur. Une fois l'envoi réussi il ne reste que l'identifiant du
 * navigateur et le drapeau d'envoi.
 * WHY: sur un poste partagé, la personne suivante ne doit rien pouvoir lire des réponses de la
 * précédente ; l'identifiant est gardé parce que c'est la fonction saisie qui distingue deux
 * personnes côté serveur.
 */
export function ecrireSauvegarde(e: EtatQuestionnaire): string {
  return JSON.stringify({ version: VERSION_SAUVEGARDE, etat: e.envoye ? { cid: e.cid, envoye: true } : e })
}

/** Même forme que celle exigée par le serveur (voir `ReponseSchema` dans reponse.ts). */
const FORME_CID = /^[A-Za-z0-9-]{8,64}$/
const FREQUENCES_IDS: readonly string[] = FREQUENCES.map((f) => f.id)
const DUREES_IDS: readonly string[] = DUREES.map((d) => d.id)
const FORMES_IDS: readonly string[] = FORMES.map((f) => f.id)
const NIVEAU_MAX = 3

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const estTexte = (v: unknown): v is string => typeof v === 'string'
const estListe = (v: unknown): v is string[] => Array.isArray(v) && v.every(estTexte)
const estNulOuParmi = (v: unknown, permis: readonly string[]) => v === null || (estTexte(v) && permis.includes(v))

/** Les champs de `modele` présents dans `lu` ; tout autre champ est écarté. */
function champsConnus<T extends object>(lu: Record<string, unknown>, modele: T): Partial<Record<keyof T, unknown>> {
  const gardes: Partial<Record<keyof T, unknown>> = {}
  for (const cle of Object.keys(modele) as (keyof T & string)[]) {
    if (lu[cle] !== undefined) gardes[cle] = lu[cle]
  }
  return gardes
}

function lireTacheSauvee(v: unknown): TacheSaisie | null {
  if (!estObjet(v) || !estTexte(v.id) || !estTexte(v.label)) return null
  const vide = tacheVide(v.id, v.label, false)
  const t: Record<keyof TacheSaisie, unknown> = { ...vide, ...champsConnus(v, vide) }
  const valide =
    typeof t.custom === 'boolean' &&
    estNulOuParmi(t.freq, FREQUENCES_IDS) &&
    estNulOuParmi(t.dur, DUREES_IDS) &&
    estNulOuParmi(t.format, FORMES_IDS) &&
    estListe(t.source) && estListe(t.pain) && estListe(t.audience) && estListe(t.wish) &&
    estTexte(t.ideal)
  return valide ? (t as TacheSaisie) : null
}

/**
 * Relit la sauvegarde du navigateur ; null si elle est absente, illisible, d'une autre version
 * ou incohérente. L'état lu est complété par l'état initial, chaque champ utilisé est vérifié,
 * et un détail dont la tâche n'existe plus ramène à l'écran des tâches.
 * WHY: `localStorage` est modifiable par n'importe quel script ou extension ; une valeur du
 * mauvais type ferait planter le rendu à chaque visite, sans issue pour l'employé.
 *
 * @example
 * const lu = lireSauvegarde(localStorage.getItem(cleSauvegarde(code)))
 * if (lu?.type === 'envoye') proposerUneNouvelleReponse(lu.cid)
 */
export function lireSauvegarde(texte: string | null): Sauvegarde | null {
  if (!texte) return null
  let lu: unknown
  try {
    lu = JSON.parse(texte)
  } catch {
    return null
  }
  if (!estObjet(lu) || lu.version !== VERSION_SAUVEGARDE || !estObjet(lu.etat)) return null
  const brut = lu.etat
  if (!estTexte(brut.cid) || !FORME_CID.test(brut.cid)) return null
  // Envoi réussi : rien d'autre n'est relu, même si une ancienne sauvegarde en contient davantage.
  if (brut.envoye === true) return { type: 'envoye', cid: brut.cid }

  const initial = etatInitial(brut.cid)
  const e: Record<keyof EtatQuestionnaire, unknown> = { ...initial, ...champsConnus(brut, initial) }
  if (!Array.isArray(e.taches) || e.taches.length > TACHES_MAX) return null
  const taches = e.taches.map(lireTacheSauvee)
  const valide =
    estTexte(e.etape) && (ETAPES as readonly string[]).includes(e.etape) &&
    Number.isInteger(e.indexTache) && (e.indexTache as number) >= 0 &&
    estTexte(e.dept) && estTexte(e.deptLibre) && estTexte(e.fonction) && estTexte(e.question) &&
    (e.famille === null || estTexte(e.famille)) &&
    (e.level === null || (Number.isInteger(e.level) && (e.level as number) >= 0 && (e.level as number) <= NIVEAU_MAX)) &&
    taches.every((t) => t !== null) &&
    estListe(e.interests) && estListe(e.formatPref) && estListe(e.brakes) &&
    e.envoye === false
  if (!valide) return null

  const etat = { ...e, taches } as EtatQuestionnaire
  if (etat.etape === 'detail' && !etat.taches[etat.indexTache]) return { type: 'en_cours', etat: { ...etat, etape: 'taches', indexTache: 0 } }
  return { type: 'en_cours', etat }
}
