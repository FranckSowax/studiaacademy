// ============================================
// Paiement Mobile Money via le portail — règles pures, sans réseau ni base
// ============================================
// Tout ce qui se décide sans appeler le portail vit ici pour être testé seul :
// format des numéros et des références, lecture de la réponse de statut,
// décision à prendre sur une ligne de paiement, contrôle des montants.

import { z } from 'zod'

export type MobileMoneyMethod = 'airtel_money' | 'moov_money'
/** Statut enregistré en base. */
export type PaymentStatus = 'en_attente' | 'paye' | 'echec' | 'rembourse'
/**
 * Statut renvoyé au navigateur. `a_verifier` : argent reçu mais accès non
 * ouvert (montant insuffisant ou dossier dans un état inattendu).
 */
export type StatutPublic = 'pending' | 'success' | 'failed' | 'a_verifier'

/** Commission du prestataire sur un encaissement. */
export const PAYIN_FEE_RATE = 0.025
/** Bornes acceptées par le portail, en FCFA entiers. */
export const MONTANT_MIN = 100
export const MONTANT_MAX = 500_000
/** Validité d'une facture, en minutes. */
export const VALIDITE_FACTURE_MINUTES = 60
/** Validité + 30 min : après une dernière vérification, la ligne expire. */
export const EXPIRATION_MINUTES = VALIDITE_FACTURE_MINUTES + 30
/** Fenêtre pendant laquelle un échec est revérifié (paiement tardif). */
export const FENETRE_TARDIVE_MINUTES = 120
/** Écart toléré entre le montant enregistré et le montant recalculé. */
export const AMOUNT_TOLERANCE = 2
export const MAX_DESCRIPTION_LENGTH = 100
export const MAX_NOM_LENGTH = 60

/**
 * Numéro gabonais au format local attendu par le portail (0 + 8 chiffres).
 * Retourne null si le numéro n'est pas exploitable.
 *
 * @example
 * toLocalMsisdn('+241 77 12 34 56') // '077123456'
 * toLocalMsisdn('077123456')        // '077123456'
 */
export function toLocalMsisdn(raw: string): string | null {
  let digits = String(raw ?? '').replace(/\D/g, '')
  if (digits.startsWith('00241')) digits = digits.slice(5)
  else if (digits.startsWith('241') && digits.length > 9) digits = digits.slice(3)
  digits = digits.replace(/^0+/, '')
  return /^\d{8}$/.test(digits) ? `0${digits}` : null
}

/**
 * Format international attendu pour la facture (241 + 8 chiffres).
 *
 * @example
 * toInternationalMsisdn('077123456') // '24177123456'
 */
export function toInternationalMsisdn(localMsisdn: string): string {
  return `241${localMsisdn.slice(1)}`
}

/**
 * Opérateur d'après le nom renvoyé par le portail une fois le paiement fait.
 *
 * @example
 * methodFromPaymentSystem('airtelmoney') // 'airtel_money'
 * methodFromPaymentSystem('moovmoney4')  // 'moov_money'
 */
export function methodFromPaymentSystem(name: unknown): MobileMoneyMethod | null {
  const value = String(name ?? '').toLowerCase()
  if (value.includes('airtel')) return 'airtel_money'
  if (value.includes('moov')) return 'moov_money'
  return null
}

/** Le portail accepte-t-il ce montant ? */
export function isAmountPayable(amount: number): boolean {
  return Number.isInteger(amount) && amount >= MONTANT_MIN && amount <= MONTANT_MAX
}

/**
 * Préfixe propre à Studia : le portail range les paiements par boutique
 * d'après le texte avant le premier « _ » de la référence.
 */
export const REFERENCE_PREFIX = 'STUD'
export const REFERENCE_RE = /^STUD_\d{13}_[0-9A-F]{12}$/

/**
 * Référence unique et imprévisible : préfixe, horodatage, 12 caractères
 * aléatoires (fournis par l'appelant, tirés côté serveur).
 *
 * @example
 * buildReference(1_764_410_000_000, 'a1b2c3d4e5f6') // 'STUD_1764410000000_A1B2C3D4E5F6'
 */
export function buildReference(now: number, aleatoire: string): string {
  return `${REFERENCE_PREFIX}_${Math.floor(now)}_${aleatoire.toUpperCase()}`
}

export type IssuePortail = 'paye' | 'echec' | 'en_attente'

/**
 * Lecture du bloc `data` renvoyé par la vérification de statut.
 * WHY: tout ce qui n'est ni « terminé » ni « échoué » (pending, not_found,
 * réponse incomplète) reste « en attente » — on ne conclut jamais à un échec
 * par défaut.
 */
export function readPortalStatus(data: unknown): IssuePortail {
  const record = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  if (record.is_completed === true) return 'paye'
  if (record.is_failed === true) return 'echec'
  return 'en_attente'
}

export type Decision = 'confirmer' | 'a_verifier' | 'echec' | 'expirer' | 'rien'

/**
 * Que faire d'une ligne de paiement après lecture du portail ?
 * WHY: le montant payé n'est fiable qu'une fois le paiement terminé, et c'est
 * la seule protection contre une facture moins chère créée avec notre
 * référence : payé mais insuffisant → `a_verifier`, jamais d'accès ouvert.
 * Un échec reste confirmable (paiement tardif sur une facture remplacée).
 *
 * @example
 * decideVerification({ statut: 'en_attente', issue: 'paye', montantPaye: 5000, montant: 5000, ageMinutes: 3 }) // 'confirmer'
 */
export function decideVerification(input: {
  statut: PaymentStatus
  issue: IssuePortail
  montantPaye: number | null
  montant: number
  ageMinutes: number
}): Decision {
  const { statut, issue, montantPaye, montant, ageMinutes } = input
  if (statut !== 'en_attente' && statut !== 'echec') return 'rien'
  if (issue === 'paye') return montantPaye !== null && montantPaye >= montant ? 'confirmer' : 'a_verifier'
  if (statut !== 'en_attente') return 'rien'
  if (issue === 'echec') return 'echec'
  return ageMinutes >= EXPIRATION_MINUTES ? 'expirer' : 'rien'
}

/** Statut montré au navigateur d'après la ligne en base. */
export function publicStatus(statut: PaymentStatus, aRegulariser: boolean): StatutPublic {
  if (statut === 'paye') return aRegulariser ? 'a_verifier' : 'success'
  if (statut === 'en_attente') return 'pending'
  return 'failed'
}

/** Le montant enregistré correspond-il au montant recalculé par le serveur ? */
export function amountMatches(recorded: number, expected: number | null): boolean {
  return expected !== null && Math.abs(recorded - expected) <= AMOUNT_TOLERANCE
}

/** Net encaissé après la commission payin (arrondi à l'entier inférieur). */
export function netAfterPayin(gross: number): number {
  return Math.floor(gross * (1 - PAYIN_FEE_RATE))
}

export function shortDescription(text: string): string {
  return text.length <= MAX_DESCRIPTION_LENGTH ? text : `${text.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
}

/**
 * Corps accepté pour lancer le paiement d'une inscription Formations IA.
 * WHY: aucun champ montant — il est toujours recalculé en base. `strictObject`
 * rejette une requête qui tenterait d'en fournir un.
 */
export const StartPaymentSchema = z.strictObject({
  code: z.string().regex(/^STU-[A-Z0-9]+-\d{4}$/, 'Code d’inscription invalide'),
})
export type StartPaymentInput = z.infer<typeof StartPaymentSchema>
