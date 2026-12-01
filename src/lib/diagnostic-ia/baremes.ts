import {
  DIFFICULTES, DUREES, FORMES, FREQUENCES, PLAFOND_DIFFICULTES, SOURCES,
  type DifficulteId, type DureeId, type FormeId, type FrequenceId, type SourceId,
} from './referentiels'

/**
 * Barèmes du diagnostic IA. Module pur : le même code tourne dans le navigateur
 * (affichage en direct) et sur le serveur (recalcul à la réception).
 */

/** Heures par an d'une tâche. @example heuresParAn('jour', 'd22') // 84 */
export function heuresParAn(freq: FrequenceId, dur: DureeId): number {
  const f = FREQUENCES.find((e) => e.id === freq)
  const d = DUREES.find((e) => e.id === dur)
  return f && d ? Math.round((f.parAn * d.minutes) / 60) : 0
}

/** @example joursDeTravail(84) // 11 */
export const joursDeTravail = (heures: number) => Math.round(heures / 8)

export interface TachePourPotentiel {
  freq: FrequenceId | null
  dur: DureeId | null
  source: readonly SourceId[]
  pain: readonly DifficulteId[]
  format: FormeId | null
  wish: readonly string[]
}

/**
 * Indice de potentiel de 8 à 97 ; null tant que fréquence et durée ne sont pas remplies.
 *
 * @example
 * potentiel({ freq: 'jour', dur: 'd22', source: ['oral'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] }) // 80
 */
export function potentiel(t: TachePourPotentiel): number | null {
  const f = FREQUENCES.find((e) => e.id === t.freq)
  const d = DUREES.find((e) => e.id === t.dur)
  if (!f || !d) return null
  const difficultes = Math.min(
    PLAFOND_DIFFICULTES,
    DIFFICULTES.filter((e) => t.pain.includes(e.id)).reduce((s, e) => s + e.points, 0),
  )
  const forme = FORMES.find((e) => e.id === t.format)?.points ?? 0
  const natures = new Set(SOURCES.filter((e) => t.source.includes(e.id)).map((e) => e.nature))
  const total =
    f.points + d.points + difficultes + forme +
    (natures.has('numerique') ? 5 : 0) + (natures.has('papier') ? 3 : 0) + (t.wish.length > 0 ? 4 : 0)
  return Math.max(8, Math.min(97, total))
}

export function libellePotentiel(p: number): 'Fort potentiel' | 'Bon potentiel' | 'Potentiel à explorer' {
  if (p >= 70) return 'Fort potentiel'
  return p >= 50 ? 'Bon potentiel' : 'Potentiel à explorer'
}

export const BADGES = {
  pionnier: { id: 'pionnier', label: 'Pionnier' },
  gisement: { id: 'gisement', label: 'Gros gisement de temps' },
  explorateur: { id: 'explorateur', label: 'Explorateur' },
  pret: { id: 'pret', label: 'Prêt à démarrer' },
} as const

/** Badge du bilan : niveau IA (0 à 3) puis total d'heures par an. */
export function badge(niveau: number, totalHeures: number) {
  if (niveau >= 3) return BADGES.pionnier
  if (totalHeures >= 250) return BADGES.gisement
  return niveau >= 1 ? BADGES.explorateur : BADGES.pret
}

/** Au-delà, une réponse est jugée incohérente et sort des projections. */
export const SEUIL_INCOHERENCE_HEURES = 1600
