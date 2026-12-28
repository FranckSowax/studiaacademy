import { FREQUENCES, type FrequenceId } from '@/lib/diagnostic-ia/referentiels'
import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import { mediane } from './relance-regles'

/**
 * Règles pures du suivi après formation : les tâches choisies par le
 * participant, les points à 1 mois et à 3 mois, et la mesure des progrès.
 */

export const ECHEANCES = [
  { jours: 30, libelle: 'à 1 mois' },
  { jours: 90, libelle: 'à 3 mois' },
] as const
export type EcheanceJours = (typeof ECHEANCES)[number]['jours']

export const USAGES = [
  { id: 'jamais', label: 'Pas encore' },
  { id: 'parfois', label: 'De temps en temps' },
  { id: 'souvent', label: 'À chaque fois' },
] as const
export type UsageIa = (typeof USAGES)[number]['id']

export const TACHES_MAX = 3
export const MINUTES_MAX = 6000
const JOUR = 86_400_000

export interface PointSuivi {
  echeance_jours: EcheanceJours
  minutes: number
  usage_ia: UsageIa
  blocage: string | null
}

export interface TacheSuivie {
  id: string
  user_id: string
  rang: number
  intitule: string
  frequence: FrequenceId
  minutes_avant: number
  points: PointSuivi[]
}

type Echec = { ok: false; error: string }
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const champs = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export const estFrequence = (v: unknown): v is FrequenceId => FREQUENCES.some((f) => f.id === v)
export const estUsage = (v: unknown): v is UsageIa => USAGES.some((u) => u.id === v)
export const estEcheance = (v: unknown): v is EcheanceJours => ECHEANCES.some((e) => e.jours === v)

function minutes(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1 && n <= MINUTES_MAX ? n : null
}
const MINUTES_INVALIDES: Echec = { ok: false, error: 'Indiquez un temps en minutes, en chiffres (par exemple 45).' }

export function lireTacheInput(
  saisie: unknown,
): { ok: true; valeurs: { intitule: string; frequence: FrequenceId; minutes_avant: number } } | Echec {
  const s = champs(saisie)
  const intitule = texte(s.intitule, 160)
  if (intitule.length < 3) return { ok: false, error: 'Décrivez la tâche en quelques mots.' }
  if (!estFrequence(s.frequence)) return { ok: false, error: 'Indiquez à quelle fréquence vous faites cette tâche.' }
  const avant = minutes(s.minutes_avant)
  if (avant === null) return MINUTES_INVALIDES
  return { ok: true, valeurs: { intitule, frequence: s.frequence, minutes_avant: avant } }
}

export function lirePointInput(
  saisie: unknown,
): { ok: true; valeurs: { minutes: number; usage_ia: UsageIa; blocage: string | null } } | Echec {
  const s = champs(saisie)
  if (!estUsage(s.usage_ia)) return { ok: false, error: 'Dites si vous utilisez l’IA pour cette tâche.' }
  const n = minutes(s.minutes)
  if (n === null) return MINUTES_INVALIDES
  return { ok: true, valeurs: { minutes: n, usage_ia: s.usage_ia, blocage: texte(s.blocage, 500) || null } }
}

export interface EtatEcheance {
  jours: EcheanceJours
  libelle: string
  /** Date d'ouverture, AAAA-MM-JJ. */
  ouvreLe: string
  ouverte: boolean
}

/** Échéances d'une formation. Vide si la date de la formation est inconnue. */
export function etatEcheances(dateFormation: string | null, maintenant: number): EtatEcheance[] {
  const debut = dateFormation ? Date.parse(`${dateFormation.slice(0, 10)}T00:00:00Z`) : NaN
  if (Number.isNaN(debut)) return []
  return ECHEANCES.map((e) => {
    const ouverture = debut + e.jours * JOUR
    return { jours: e.jours, libelle: e.libelle, ouvreLe: new Date(ouverture).toISOString().slice(0, 10), ouverte: maintenant >= ouverture }
  })
}

/** Le point à remplir maintenant : la dernière échéance ouverte, ou null. */
export function echeanceCourante(echeances: EtatEcheance[]): EtatEcheance | null {
  return echeances.filter((e) => e.ouverte).at(-1) ?? null
}

export const pointDe = (t: TacheSuivie, jours: EcheanceJours) => t.points.find((p) => p.echeance_jours === jours) ?? null

const heuresParAn = (frequence: FrequenceId, min: number) => ((FREQUENCES.find((f) => f.id === frequence)?.parAn ?? 0) * min) / 60

export interface Progres {
  /** Temps gagné en %, négatif si la tâche prend plus de temps qu'avant. */
  gainPct: number
  heuresGagneesParAn: number
}

/** Progrès sur des tâches à une échéance, pondéré par leur fréquence ; null sans aucun point. */
export function progres(taches: TacheSuivie[], jours: EcheanceJours): Progres | null {
  let avant = 0
  let apres = 0
  for (const t of taches) {
    const p = pointDe(t, jours)
    if (!p) continue
    avant += heuresParAn(t.frequence, t.minutes_avant)
    apres += heuresParAn(t.frequence, p.minutes)
  }
  if (avant === 0) return null
  return { gainPct: Math.round(((avant - apres) / avant) * 100), heuresGagneesParAn: Math.round(avant - apres) }
}

/** Une piste pour la suite, d'après la réponse du participant. */
export function conseilPour(tache: TacheSuivie, point: PointSuivi): string {
  if (point.usage_ia === 'jamais') return 'Reprenez une demande prête à l’emploi ci-dessous et essayez-la sur cette tâche, une seule fois, cette semaine.'
  if (point.minutes >= tache.minutes_avant) {
    return 'Le temps n’a pas baissé : précisez ce que vous voulez, à partir de quoi et sous quelle forme, puis continuez la conversation au lieu de recommencer.'
  }
  if (point.usage_ia === 'parfois') return 'Le gain est là. Gardez votre meilleure demande dans vos notes pour la réutiliser à chaque fois.'
  return 'Bon réflexe installé. Relisez toujours les chiffres, les dates et les noms, et partagez votre demande avec un collègue.'
}

export interface ResumeEcheance {
  jours: EcheanceJours
  libelle: string
  personnes: number
  mediane_avant: number | null
  mediane_apres: number | null
  progres: Progres | null
  usages: Record<UsageIa, number>
}

export interface ResumeSuivi {
  personnes: number
  taches: number
  echeances: ResumeEcheance[]
}

export function resumerSuivi(taches: TacheSuivie[]): ResumeSuivi {
  return {
    personnes: new Set(taches.map((t) => t.user_id)).size,
    taches: taches.length,
    echeances: ECHEANCES.map(({ jours, libelle }) => {
      const faites = taches.flatMap((t) => {
        const point = pointDe(t, jours)
        return point ? [{ t, point }] : []
      })
      const usages: Record<UsageIa, number> = { jamais: 0, parfois: 0, souvent: 0 }
      for (const f of faites) usages[f.point.usage_ia]++
      return {
        jours,
        libelle,
        personnes: new Set(faites.map((f) => f.t.user_id)).size,
        mediane_avant: mediane(faites.map((f) => f.t.minutes_avant)),
        mediane_apres: mediane(faites.map((f) => f.point.minutes)),
        progres: progres(taches, jours),
        usages,
      }
    }),
  }
}

export interface RappelAtelier {
  /** Ce que la personne avait prévu de refaire, avec ses mots. */
  engagement: string | null
  /** Ses mesures avec et sans IA pendant la séance. */
  mesures: { titre: string; texte: string }[]
}

/** Ce que le participant avait répondu pendant l'atelier, pour l'aider à choisir ses tâches. */
export function rappelAtelier(donnees: DonneesSessionLive | null, compte: { id: string; email: string | null }): RappelAtelier {
  const email = compte.email?.trim().toLowerCase()
  const reponses = (donnees?.participants ?? [])
    .filter((p) => p.academy_user_id === compte.id || (!!email && p.email?.trim().toLowerCase() === email))
    .flatMap((p) => p.reponses ?? [])
  const lisibles = reponses.flatMap((r) => (typeof r.texte === 'string' && r.texte.trim() ? [{ ...r, texte: r.texte.trim() }] : []))
  return {
    engagement: lisibles.find((r) => r.type === 'ouverte' && /t[âa]che/i.test(r.titre))?.texte.slice(0, 160) ?? null,
    mesures: lisibles.filter((r) => r.type === 'exercice' && /\d+\s*min/.test(r.texte)).map((r) => ({ titre: r.titre, texte: r.texte })),
  }
}
