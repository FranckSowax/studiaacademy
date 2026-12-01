// ============================================
// Rémunération des formateurs — règles pures (sans E/S)
// ============================================
// Montants en FCFA entiers. Une ligne est liée à une session Studia Live
// (forfait) ou libre (présentiel, préparation, prime).

import { formatNumber } from '@/lib/utils'
import { estAnimeePar } from './sessions-regles'

/**
 * Montant affiché, identique côté serveur et navigateur.
 *
 * @example
 * formatFcfa(25000) // '25 000 FCFA' (espace fine insécable)
 */
export const formatFcfa = (montant: number) => `${formatNumber(montant)} FCFA`

export const MONTANT_MIN = 1
export const MONTANT_MAX = 10_000_000
const LIBELLE_MAX = 200
const REFERENCE_MAX = 100

export type StatutRemuneration = 'a_payer' | 'paye' | 'annule'

export const LIBELLES_STATUT: Record<StatutRemuneration, string> = {
  a_payer: 'À payer',
  paye: 'Payé',
  annule: 'Annulé',
}

export interface LigneRemuneration {
  id: string
  liveSessionId: string | null
  libelle: string
  /** AAAA-MM-JJ ; peut manquer pour une session sans date. */
  datePrestation: string | null
  montant: number
  statut: StatutRemuneration
  /** AAAA-MM-JJ, renseignée pour une ligne payée. */
  payeLe: string | null
  referencePaiement: string | null
  createdAt: string
}

type Resultat<T> = ({ ok: true } & T) | { ok: false; error: string }

/**
 * Vrai pour une date AAAA-MM-JJ qui existe au calendrier.
 *
 * @example
 * estDateIso('2026-02-30') // false
 */
export function estDateIso(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false
  const d = new Date(`${valeur}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valeur
}

/**
 * Montant saisi par l'admin : entier FCFA de 1 à 10 000 000. Une saisie
 * « 25 000 » (espaces de milliers) est acceptée.
 *
 * @example
 * lireMontant('25 000') // { ok: true, montant: 25000 }
 */
export function lireMontant(valeur: unknown): Resultat<{ montant: number }> {
  const erreur = { ok: false as const, error: `Indiquez un montant entier entre ${MONTANT_MIN} et 10 000 000 FCFA.` }
  let n: number
  if (typeof valeur === 'number') n = valeur
  else if (typeof valeur === 'string') {
    // WHY: les espaces de milliers (y compris insécables) viennent souvent d'un copier-coller.
    const chiffres = valeur.replace(/[\s  ]/g, '')
    if (!/^\d+$/.test(chiffres)) return erreur
    n = Number(chiffres)
  } else return erreur
  if (!Number.isInteger(n) || n < MONTANT_MIN || n > MONTANT_MAX) return erreur
  return { ok: true, montant: n }
}

/**
 * Ligne libre saisie par l'admin : libellé (1 à 200 caractères), date, montant.
 *
 * @example
 * validerLigneLibre({ libelle: 'Prime', date: '2026-11-02', montant: '40 000' })
 */
export function validerLigneLibre(saisie: {
  libelle: unknown
  date: unknown
  montant: unknown
}): Resultat<{ ligne: { libelle: string; date: string; montant: number } }> {
  const libelle = typeof saisie.libelle === 'string' ? saisie.libelle.trim() : ''
  if (!libelle) return { ok: false, error: 'Indiquez un libellé.' }
  if (libelle.length > LIBELLE_MAX) return { ok: false, error: `Le libellé dépasse ${LIBELLE_MAX} caractères.` }
  if (!estDateIso(saisie.date)) return { ok: false, error: 'Indiquez une date valide.' }
  const montant = lireMontant(saisie.montant)
  if (!montant.ok) return montant
  return { ok: true, ligne: { libelle, date: saisie.date, montant: montant.montant } }
}

/**
 * Date et référence d'un paiement. Sans date, celle du jour (Libreville).
 * Une date postérieure à `aujourdhui` (jour de Libreville) est refusée : on
 * note un paiement effectué, pas un paiement prévu.
 *
 * @example
 * validerDatePaiement({ date: '', reference: '' }, '2026-12-01') // { ok: true, date: '2026-12-01', reference: null }
 */
export function validerDatePaiement(
  saisie: { date: unknown; reference: unknown },
  aujourdhui: string,
): Resultat<{ date: string; reference: string | null }> {
  const brute = typeof saisie.date === 'string' ? saisie.date.trim() : ''
  const date = brute || aujourdhui
  if (!estDateIso(date)) return { ok: false, error: 'Indiquez une date de paiement valide.' }
  // Dates ISO AAAA-MM-JJ : l'ordre alphabétique est l'ordre chronologique.
  if (date > aujourdhui) return { ok: false, error: 'La date de paiement ne peut pas être dans le futur.' }
  const reference = typeof saisie.reference === 'string' ? saisie.reference.trim() : ''
  if (reference.length > REFERENCE_MAX) return { ok: false, error: `La référence dépasse ${REFERENCE_MAX} caractères.` }
  return { ok: true, date, reference: reference || null }
}

const TRANSITIONS: Record<StatutRemuneration, StatutRemuneration[]> = {
  a_payer: ['paye', 'annule'],
  paye: ['a_payer', 'annule'],
  annule: [],
}

/**
 * Changements de statut permis. Une ligne annulée ne change plus.
 *
 * @example
 * transitionPermise('paye', 'a_payer') // true (annulation du paiement)
 */
export function transitionPermise(de: StatutRemuneration, vers: StatutRemuneration): boolean {
  return TRANSITIONS[de].includes(vers)
}

export interface TotauxRemuneration {
  aPayer: number
  /** Payé pendant l'année civile en cours, d'après la date de paiement. */
  payeAnnee: number
  payeTotal: number
}

/**
 * Totaux d'un formateur. Les lignes annulées ne comptent pas.
 *
 * @example
 * totauxRemuneration(lignes, aujourdhuiLibreville())
 */
export function totauxRemuneration(lignes: LigneRemuneration[], aujourdhui: string): TotauxRemuneration {
  const annee = aujourdhui.slice(0, 4)
  const totaux: TotauxRemuneration = { aPayer: 0, payeAnnee: 0, payeTotal: 0 }
  for (const l of lignes) {
    if (l.statut === 'a_payer') totaux.aPayer += l.montant
    if (l.statut !== 'paye') continue
    totaux.payeTotal += l.montant
    if (l.payeLe?.startsWith(annee)) totaux.payeAnnee += l.montant
  }
  return totaux
}

/**
 * Les plus récentes d'abord : date de prestation décroissante (sans date en
 * dernier), puis date de saisie.
 */
export function trierRemunerations<T extends Pick<LigneRemuneration, 'datePrestation' | 'createdAt'>>(lignes: T[]): T[] {
  return [...lignes].sort((a, b) => {
    if (a.datePrestation !== b.datePrestation) {
      if (!a.datePrestation) return 1
      if (!b.datePrestation) return -1
      return b.datePrestation.localeCompare(a.datePrestation)
    }
    return b.createdAt.localeCompare(a.createdAt)
  })
}

/**
 * Ce que le formateur voit : ses lignes non annulées, les plus récentes d'abord.
 * WHY: une ligne annulée est une erreur de saisie ; elle reste dans
 * l'historique de l'admin mais ne doit pas inquiéter le formateur.
 */
export function remunerationsDuFormateur(lignes: LigneRemuneration[]): LigneRemuneration[] {
  return trierRemunerations(lignes.filter((l) => l.statut !== 'annule'))
}

export interface FicheEmail {
  id: string
  email: string | null
}

/**
 * Fiche à payer pour une session : celle dont l'adresse est l'animateur
 * enregistré par Studia Live, à défaut celle de l'attribution, sinon personne.
 * WHY: une adresse d'animateur qui ne correspond à aucune fiche (formateur
 * extérieur, faute de frappe) compte comme inconnue : on retombe sur
 * l'attribution.
 *
 * @example
 * animateurDeSession({ emailAnimateur: 'Awa@x.ga', attribueA: 'c2' }, fiches) // 'c1' si awa@x.ga est c1
 */
export function animateurDeSession(
  session: { emailAnimateur: string | null; attribueA: string | null },
  fiches: FicheEmail[],
): string | null {
  const parEmail = fiches.find((f) => estAnimeePar(session.emailAnimateur, f.email))
  return parEmail?.id ?? session.attribueA ?? null
}

export interface SessionCloturee {
  id: string
  titre: string
  date: string | null
  emailAnimateur: string | null
  attribueA: string | null
}

/**
 * Sessions clôturées animées par cette fiche qui n'ont pas encore de ligne
 * active (non annulée).
 *
 * @example
 * sessionsSansRemuneration(sessions, new Set(['s2']), 'c1', fiches)
 */
export function sessionsSansRemuneration(
  sessions: SessionCloturee[],
  sessionsRemunerees: Set<string>,
  collaboratorId: string,
  fiches: FicheEmail[],
): SessionCloturee[] {
  return sessions.filter((s) => !sessionsRemunerees.has(s.id) && animateurDeSession(s, fiches) === collaboratorId)
}
