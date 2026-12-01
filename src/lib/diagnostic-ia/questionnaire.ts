import { badge, heuresParAn, joursDeTravail, potentiel } from './baremes'
import type { DifficulteId, DureeId, FormeId, FrequenceId, SourceId } from './referentiels'

export const VERSION_SAUVEGARDE = 1
export const TACHES_MAX = 3
export const cleSauvegarde = (code: string) => `studia-diagnostic:${code}`

export type Etape = 'accueil' | 'profil' | 'taches' | 'detail' | 'au_dela' | 'bilan'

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

/** Relit la sauvegarde du navigateur ; null si elle est absente, illisible ou d'une autre version. */
export function lireSauvegarde(texte: string | null): EtatQuestionnaire | null {
  if (!texte) return null
  try {
    const lu = JSON.parse(texte) as { version?: number; etat?: Partial<EtatQuestionnaire> }
    const e = lu.etat
    if (lu.version !== VERSION_SAUVEGARDE || !e || typeof e.cid !== 'string' || !Array.isArray(e.taches) || typeof e.etape !== 'string') return null
    return e as EtatQuestionnaire
  } catch {
    return null
  }
}
