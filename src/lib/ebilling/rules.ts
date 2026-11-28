// ============================================
// eBilling (Billing Easy / SHAP) — règles pures, sans réseau ni base
// ============================================
// Tout ce qui se décide sans appeler eBilling vit ici pour être testé seul :
// format des numéros, correspondance des opérateurs, lecture de l'état d'une
// facture, décision de réconciliation, frais.

import { z } from 'zod'

export type MobileMoneyMethod = 'airtel_money' | 'moov_money'
export type PaymentStatus = 'en_attente' | 'paye' | 'echec' | 'rembourse'

/** Nom attendu par eBilling pour la collecte (différent du payout). */
export const PAYMENT_SYSTEM_NAME: Record<MobileMoneyMethod, string> = {
  airtel_money: 'airtelmoney',
  moov_money: 'moovmoney1',
}

/** Commission eBilling sur un encaissement. */
export const PAYIN_FEE_RATE = 0.025
/** Délai avant de considérer une facture non payée comme en échec. */
export const FAILURE_AFTER_MINUTES = 60
/** Fenêtre pendant laquelle un échec est revérifié (paiement tardif). */
export const LATE_PAYMENT_WINDOW_HOURS = 24
/** Écart toléré entre le montant enregistré et le montant recalculé. */
export const AMOUNT_TOLERANCE = 2
/** Prudence eBilling : description courte. */
export const MAX_DESCRIPTION_LENGTH = 100

/**
 * Numéro gabonais au format local attendu par eBilling (0 + 8 chiffres).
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

/** Opérateur probable d'après le préfixe (06 = Moov, 07 = Airtel) ; null si inconnu. */
export function guessMethod(localMsisdn: string): MobileMoneyMethod | null {
  if (localMsisdn.startsWith('07')) return 'airtel_money'
  if (localMsisdn.startsWith('06')) return 'moov_money'
  return null
}

export type BillOutcome = 'paye' | 'non_paye' | 'inconnu'

/** Lecture du champ `state` d'une facture eBilling. */
export function readBillState(state: unknown): BillOutcome {
  const value = String(state ?? '').toLowerCase()
  if (value === 'processed' || value === 'paid') return 'paye'
  if (value === 'ready' || value === 'expired') return 'non_paye'
  return 'inconnu'
}

export type ReconcileDecision = 'confirmer' | 'echec' | 'rien'

/**
 * Décision de la réconciliation planifiée.
 * WHY: une facture encore `ready` après 60 min passe en échec, mais un échec
 * reste confirmable — le client peut valider le push USSD très tard, et
 * l'argent serait alors encaissé sans que le dossier soit payé.
 */
export function decideReconcile(
  statut: PaymentStatus,
  state: unknown,
  ageMinutes: number,
): ReconcileDecision {
  if (statut !== 'en_attente' && statut !== 'echec') return 'rien'
  const outcome = readBillState(state)
  if (outcome === 'paye') return 'confirmer'
  if (outcome === 'non_paye' && statut === 'en_attente' && ageMinutes >= FAILURE_AFTER_MINUTES) {
    return 'echec'
  }
  return 'rien'
}

/** Le montant enregistré correspond-il au montant recalculé par le serveur ? */
export function amountMatches(recorded: number, expected: number | null): boolean {
  return expected !== null && Math.abs(recorded - expected) <= AMOUNT_TOLERANCE
}

/** Net encaissé après la commission payin (arrondi à l'entier inférieur). */
export function netAfterPayin(gross: number): number {
  return Math.floor(gross * (1 - PAYIN_FEE_RATE))
}

/** Préfixe qui identifie les transactions Studia chez eBilling. */
export const REFERENCE_PREFIX = 'STUD'

/**
 * Référence unique envoyée dans `label`, toujours préfixée par STUD.
 *
 * @example
 * buildReference('STU-F1-0001', 1_700_000_000_000) // 'STUD-F1-0001-1700000000'
 */
export function buildReference(codePublic: string, now: number = Date.now()): string {
  // WHY: le code public commence déjà par « STU- » ; on le retire pour ne pas
  // produire « STUD-STU-… ».
  const suffix = codePublic.replace(/^STU-/, '')
  return `${REFERENCE_PREFIX}-${suffix}-${Math.floor(now / 1000)}`
}

export function shortDescription(text: string): string {
  return text.length <= MAX_DESCRIPTION_LENGTH ? text : `${text.slice(0, MAX_DESCRIPTION_LENGTH - 1)}…`
}

/**
 * Corps accepté pour lancer un paiement.
 * WHY: aucun champ montant — il est toujours recalculé en base. `strictObject`
 * rejette une requête qui tenterait d'en fournir un.
 */
export const StartPaymentSchema = z.strictObject({
  code: z.string().regex(/^STU-[A-Z0-9]+-\d{4}$/, 'Code d’inscription invalide'),
  telephone: z.string().max(30),
  operateur: z.enum(['airtel_money', 'moov_money']),
})
export type StartPaymentInput = z.infer<typeof StartPaymentSchema>
