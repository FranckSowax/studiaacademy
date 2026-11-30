// ============================================
// Bilan hebdomadaire envoyé à l'acheteur — règles pures (sans E/S)
// ============================================
// Quand envoyer, et quoi dire. Les dates sont des chaînes ISO.

import { echapper } from './messages'

export interface LigneBilan {
  nom: string
  type: 'formation' | 'evenement'
  /** null : cadeau pas encore activé. */
  activeLe: string | null
  leconsFaites: number
  leconsTotal: number
  /** Leçons terminées depuis le dernier bilan (ou depuis le paiement). */
  leconsDepuis: number
  derniereActivite: string | null
  /** Dernier score de quiz, en pourcentage. */
  dernierQuiz: number | null
  /** Formation terminée le… ; pour un événement : place confirmée le… */
  termineLe: string | null
}

export const INTERVALLE_JOURS = 7
export const DUREE_MAX_JOURS = 183

export type DecisionBilan = 'attendre' | 'hebdomadaire' | 'final' | 'clore'

const JOUR_MS = 24 * 3600 * 1000
const instant = (iso: string) => Date.parse(iso)

/**
 * Ce qu'il faut faire d'un cadeau ce soir : attendre, envoyer le bilan de la
 * semaine, envoyer le bilan final, ou ne plus s'en occuper.
 * WHY: les dates sont comparées en instants, pas en texte — Postgres rend
 * « +00:00 », `toISOString` rend « Z ».
 *
 * @example
 * bilanAEnvoyer({ payeLe, dernierBilanLe: null, clos: false }, lignes, new Date().toISOString())
 * // 'attendre' | 'hebdomadaire' | 'final' | 'clore'
 */
export function bilanAEnvoyer(
  cadeau: { payeLe: string; dernierBilanLe: string | null; clos: boolean },
  lignes: LigneBilan[],
  maintenant: string,
): DecisionBilan {
  const now = instant(maintenant)
  if (cadeau.clos || (now - instant(cadeau.payeLe)) / JOUR_MS > DUREE_MAX_JOURS) return 'clore'

  // WHY: le bilan final clôt le suivi ; il ne part que si TOUS les bénéficiaires
  // non annulés ont activé ET terminé. Sinon un bénéficiaire qui n'a pas encore
  // activé son cadeau ne serait plus jamais suivi.
  if (lignes.length > 0 && lignes.every((l) => l.activeLe !== null && l.termineLe !== null)) return 'final'

  const reference = cadeau.dernierBilanLe ?? cadeau.payeLe
  const ref = instant(reference)
  if ((now - ref) / JOUR_MS < INTERVALLE_JOURS) return 'attendre'

  const apresReference = (iso: string | null) => iso !== null && instant(iso) > ref
  const nouveau = lignes.some((l) =>
    cadeau.dernierBilanLe === null && l.activeLe !== null
      ? true
      : apresReference(l.activeLe) || apresReference(l.derniereActivite) || apresReference(l.termineLe) || l.leconsDepuis > 0,
  )
  return nouveau ? 'hebdomadaire' : 'attendre'
}

const dateLongue = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Libreville' })

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

function phrase(l: LigneBilan): string {
  if (l.activeLe === null) return `${l.nom} : cadeau pas encore activé`
  if (l.type === 'evenement') return `${l.nom} : place confirmée`
  const pourcent = l.leconsTotal > 0 ? Math.round((l.leconsFaites / l.leconsTotal) * 100) : 0
  const details = [
    l.leconsDepuis > 0 ? `${pluriel(l.leconsDepuis, 'leçon')} ${l.leconsDepuis > 1 ? 'terminées' : 'terminée'} cette semaine` : null,
    l.derniereActivite ? `dernière activité le ${dateLongue(l.derniereActivite)}` : null,
    l.dernierQuiz !== null ? `dernier quiz : ${l.dernierQuiz} %` : null,
    l.termineLe ? `Formation terminée le ${dateLongue(l.termineLe)}` : null,
  ].filter((d): d is string => d !== null)
  return [`${l.nom} : ${pluriel(l.leconsFaites, 'leçon')} sur ${l.leconsTotal} (${pourcent} %)`, ...details].join(' · ')
}

/**
 * Sujet, texte et HTML du bilan. Seules les informations prévues y figurent :
 * ni réponses, ni documents, ni autres formations. Toute valeur saisie est
 * échappée dans le HTML.
 *
 * @example
 * const { sujet, texte, html } = contenuBilan({ acheteur: 'Jean', titre: 'Excel', final: false, lignes })
 */
export function contenuBilan(p: {
  acheteur: string
  titre: string
  final: boolean
  lignes: LigneBilan[]
}): { sujet: string; texte: string; html: string } {
  const paragraphes = [
    `Bonjour ${p.acheteur},`,
    p.final
      ? `Voici le bilan final de la formation « ${p.titre} » que vous avez offerte.`
      : `Voici où en sont les bénéficiaires de la formation « ${p.titre} » que vous avez offerte.`,
    ...p.lignes.map(phrase),
    '— Studia Academy',
  ]
  return {
    sujet: `${p.final ? 'Bilan final' : 'Bilan de la semaine'} — ${p.titre}`,
    texte: paragraphes.join('\n\n'),
    html: paragraphes.map((l) => `<p>${echapper(l)}</p>`).join(''),
  }
}
