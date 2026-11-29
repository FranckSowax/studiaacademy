// ============================================
// Paiement des inscriptions Formations IA via eBilling — serveur uniquement
// ============================================
// Orchestration base + eBilling : lancer un paiement, relire son état,
// réconcilier les paiements laissés en attente. Le montant vient toujours de
// fia_formations (computeFiaLine), jamais du navigateur.

import { createAdminClient } from '@/lib/supabase/admin'
import { computeFiaLine } from '@/lib/formations-ia-pricing'
import { consumeRateLimit, type RateLimitRule } from '@/lib/security/rate-limit'
import { EbillingError, createInvoice, getBillState, sendUssdPush } from './client'
import {
  FAILURE_AFTER_MINUTES,
  LATE_PAYMENT_WINDOW_HOURS,
  amountMatches,
  buildReference,
  decideReconcile,
  readBillState,
  type MobileMoneyMethod,
  type PaymentStatus,
} from './rules'

/** Quotas propres au paiement (clé → règle), consommés par les routes. */
export const PAYMENT_RATE_LIMITS = {
  /** Lancements de paiement depuis une même IP. */
  startPerIp: { limit: 10, windowSeconds: 3600 },
  /** Push USSD vers un même numéro : évite de harceler un téléphone tiers. */
  pushPerMsisdn: { limit: 5, windowSeconds: 3600 },
  /** Lectures d'état depuis une même IP (polling à 5 s = 12 appels/min). */
  statusPerIp: { limit: 150, windowSeconds: 600 },
  /** Une seule réconciliation à la fois. */
  reconcileLock: { limit: 1, windowSeconds: 120 },
} as const satisfies Record<string, RateLimitRule>

/** Une facture en attente plus ancienne n'est plus relancée : on en crée une autre. */
const REUSE_PENDING_MINUTES = 50
/** Ancienneté minimale avant qu'une réconciliation relise un paiement en attente. */
const RECONCILE_MIN_AGE_MINUTES = 2
const RECONCILE_BATCH = 40
const RECONCILE_BUDGET_MS = 240_000

interface PaiementRow {
  id: string
  inscription_id: string
  bill_id: string
  montant: number
  statut: PaymentStatus
  created_at: string
}

interface InscriptionRow {
  id: string
  code_public: string
  type: 'individuel' | 'entreprise'
  nb_participants: number
  nom: string
  prenom: string
  email: string | null
  statut: 'en_attente_paiement' | 'payee' | 'annulee'
  fia_sessions: { fia_formations: { titre: string; prix_fcfa: number | null; prix_groupe_fcfa: number | null } | null } | null
}

const INSCRIPTION_COLUMNS =
  'id, code_public, type, nb_participants, nom, prenom, email, statut, fia_sessions(fia_formations(titre, prix_fcfa, prix_groupe_fcfa))'
const PAIEMENT_COLUMNS = 'id, inscription_id, bill_id, montant, statut, created_at'

type Admin = ReturnType<typeof createAdminClient>

function expectedAmount(inscription: InscriptionRow): number | null {
  const formation = inscription.fia_sessions?.fia_formations
  if (!formation) return null
  return computeFiaLine(
    { prixFcfa: formation.prix_fcfa, prixGroupeFcfa: formation.prix_groupe_fcfa },
    inscription.type,
    inscription.nb_participants,
  ).total
}

const ageMinutes = (row: PaiementRow) => (Date.now() - new Date(row.created_at).getTime()) / 60_000

function logEbilling(step: string, error: unknown): void {
  // WHY: jamais l'objet d'erreur complet — uniquement le type et le statut HTTP.
  const detail = error instanceof EbillingError ? `${error.kind} ${error.status ?? ''} ${error.step ? `(${error.step}) ` : ''}${error.message}` : 'erreur interne'
  console.error(`[ebilling] ${step}: ${detail}`)
}

/**
 * Confirme un paiement vu « payé » chez eBilling. Idempotent : la fonction SQL
 * ne modifie rien si le paiement est déjà confirmé.
 */
async function confirm(admin: Admin, row: PaiementRow, referencePsp: string | null): Promise<void> {
  const { data: inscription } = await admin
    .from('fia_inscriptions')
    .select(INSCRIPTION_COLUMNS)
    .eq('id', row.inscription_id)
    .maybeSingle()
  const expected = inscription ? expectedAmount(inscription as unknown as InscriptionRow) : null
  // WHY: l'argent est encaissé quoi qu'il arrive ; un écart de montant ne
  // devient pas un échec mais un dossier « à régulariser » pour l'équipe.
  const note = amountMatches(row.montant, expected)
    ? null
    : `Montant facturé ${row.montant} FCFA, montant attendu ${expected ?? 'inconnu'}`

  const { data, error } = await admin.rpc('fia_confirmer_paiement', {
    p_paiement_id: row.id,
    p_reference_psp: referencePsp,
    p_note: note,
  })
  if (error) throw new Error(`fia_confirmer_paiement: ${error.code ?? ''}`)
  if (data === 'a_regulariser') console.warn(`[ebilling] paiement ${row.id} à régulariser`)
}

export type StartPaymentResult =
  | { ok: true; paiementId: string; statut: PaymentStatus }
  | { ok: false; status: number; error: string; paiementId?: string }

/**
 * Lance (ou relance) le paiement d'une inscription : facture eBilling,
 * enregistrement en base, puis push USSD sur le téléphone du payeur.
 *
 * @example
 * await startPayment('STU-F1-0001', '077123456', 'airtel_money')
 */
export async function startPayment(
  code: string,
  payerMsisdn: string,
  method: MobileMoneyMethod,
): Promise<StartPaymentResult> {
  const admin = createAdminClient()
  const { data } = await admin.from('fia_inscriptions').select(INSCRIPTION_COLUMNS).eq('code_public', code).maybeSingle()
  const inscription = data as unknown as InscriptionRow | null
  if (!inscription) return { ok: false, status: 404, error: 'Inscription introuvable.' }
  if (inscription.statut === 'payee') return { ok: false, status: 409, error: 'Ce dossier est déjà réglé.' }
  if (inscription.statut === 'annulee') return { ok: false, status: 409, error: 'Ce dossier a été annulé.' }

  const amount = expectedAmount(inscription)
  if (amount === null) return { ok: false, status: 400, error: 'Cette formation est sur devis.' }

  const pendingQuery = () =>
    admin.from('fia_paiements').select(PAIEMENT_COLUMNS).eq('inscription_id', inscription.id).eq('statut', 'en_attente').maybeSingle()

  let paiement = (await pendingQuery()).data as PaiementRow | null

  try {
    if (paiement && (ageMinutes(paiement) >= REUSE_PENDING_MINUTES || !amountMatches(paiement.montant, amount))) {
      // Facture trop ancienne ou prix modifié : on vérifie qu'elle n'a pas été
      // payée entre-temps avant de la remplacer.
      const bill = await getBillState(paiement.bill_id)
      if (readBillState(bill.state) === 'paye') {
        await confirm(admin, paiement, bill.psTransactionId)
        return { ok: true, paiementId: paiement.id, statut: 'paye' }
      }
      await admin.from('fia_paiements').update({ statut: 'echec', updated_at: new Date().toISOString() }).eq('id', paiement.id).eq('statut', 'en_attente')
      paiement = null
    }

    if (!paiement) {
      const reference = buildReference(inscription.code_public)
      const billId = await createInvoice({
        amount,
        reference,
        description: `Inscription ${inscription.code_public} — ${inscription.fia_sessions?.fia_formations?.titre ?? 'Formation IA'}`,
        payerMsisdn,
        payerLastName: inscription.nom,
        payerFirstName: inscription.prenom,
        payerEmail: inscription.email ?? process.env.EBILLING_DEFAULT_PAYER_EMAIL ?? '',
      })
      // WHY: trace écrite AVANT le push — sans elle un paiement ne pourrait
      // pas être rapproché.
      const inserted = await admin
        .from('fia_paiements')
        .insert({ inscription_id: inscription.id, bill_id: billId, reference, montant: amount, methode: method, payer_msisdn: payerMsisdn })
        .select(PAIEMENT_COLUMNS)
        .single()
      if (inserted.error) {
        // 23505 : une autre requête vient de créer la facture en attente.
        paiement = inserted.error.code === '23505' ? ((await pendingQuery()).data as PaiementRow | null) : null
        if (!paiement) {
          console.error(`[ebilling] enregistrement du paiement impossible: ${inserted.error.code ?? ''}`)
          return { ok: false, status: 500, error: 'Paiement momentanément indisponible.' }
        }
      } else {
        paiement = inserted.data as PaiementRow
      }
    } else {
      await admin.from('fia_paiements').update({ methode: method, payer_msisdn: payerMsisdn, updated_at: new Date().toISOString() }).eq('id', paiement.id)
    }
  } catch (error) {
    logEbilling('création de facture', error)
    const unavailable = error instanceof EbillingError && error.kind === 'config'
    return { ok: false, status: unavailable ? 503 : 502, error: 'Le paiement en ligne est momentanément indisponible.' }
  }

  try {
    await sendUssdPush(paiement.bill_id, method, payerMsisdn)
  } catch (error) {
    logEbilling('push USSD', error)
    return {
      ok: false,
      status: 502,
      paiementId: paiement.id,
      error: 'La demande n’a pas pu être envoyée sur ce numéro. Vérifiez le numéro et l’opérateur, puis réessayez.',
    }
  }
  return { ok: true, paiementId: paiement.id, statut: 'en_attente' }
}

/**
 * État d'un paiement pour le polling. Ne rappelle eBilling que si le paiement
 * est encore en attente ; une erreur eBilling laisse l'état inchangé.
 */
export async function refreshPayment(paiementId: string): Promise<PaymentStatus | null> {
  const admin = createAdminClient()
  const { data } = await admin.from('fia_paiements').select(PAIEMENT_COLUMNS).eq('id', paiementId).maybeSingle()
  const row = data as PaiementRow | null
  if (!row) return null
  if (row.statut !== 'en_attente') return row.statut

  try {
    const bill = await getBillState(row.bill_id)
    if (readBillState(bill.state) !== 'paye') return 'en_attente'
    await confirm(admin, row, bill.psTransactionId)
    return 'paye'
  } catch (error) {
    logEbilling('lecture d’état', error)
    return 'en_attente'
  }
}

export interface ReconcileReport {
  skipped?: 'deja_en_cours'
  checked: number
  confirmed: number
  failed: number
  errors: number
}

/**
 * Réconciliation planifiée : relit chez eBilling les paiements en attente
 * (client qui a fermé l'onglet) et les échecs récents (paiement tardif).
 */
export async function reconcilePayments(): Promise<ReconcileReport> {
  const report: ReconcileReport = { checked: 0, confirmed: 0, failed: 0, errors: 0 }
  if (!(await consumeRateLimit('ebilling:reconcile', PAYMENT_RATE_LIMITS.reconcileLock))) {
    return { ...report, skipped: 'deja_en_cours' }
  }

  const admin = createAdminClient()
  const now = Date.now()
  const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString()
  const [pending, lateFailures] = await Promise.all([
    admin.from('fia_paiements').select(PAIEMENT_COLUMNS).eq('statut', 'en_attente').lt('created_at', iso(RECONCILE_MIN_AGE_MINUTES)).order('created_at').limit(RECONCILE_BATCH),
    admin.from('fia_paiements').select(PAIEMENT_COLUMNS).eq('statut', 'echec').gt('created_at', iso(LATE_PAYMENT_WINDOW_HOURS * 60)).order('created_at', { ascending: false }).limit(RECONCILE_BATCH),
  ])
  const rows = [...((pending.data ?? []) as PaiementRow[]), ...((lateFailures.data ?? []) as PaiementRow[])]

  for (const row of rows) {
    if (Date.now() - now > RECONCILE_BUDGET_MS) break
    report.checked += 1
    try {
      const bill = await getBillState(row.bill_id)
      const decision = decideReconcile(row.statut, bill.state, ageMinutes(row))
      if (decision === 'confirmer') {
        await confirm(admin, row, bill.psTransactionId)
        report.confirmed += 1
      } else if (decision === 'echec') {
        await admin
          .from('fia_paiements')
          .update({ statut: 'echec', notes: `Non payé après ${FAILURE_AFTER_MINUTES} min`, updated_at: new Date().toISOString() })
          .eq('id', row.id)
          .eq('statut', 'en_attente')
        report.failed += 1
      }
    } catch (error) {
      logEbilling('réconciliation', error)
      report.errors += 1
    }
  }
  return report
}
