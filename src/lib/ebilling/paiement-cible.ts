// ============================================
// Paiement Mobile Money intégré d'une inscription — serveur uniquement
// ============================================
// Formations en ligne (formation_enrollments) et présentiel / événements
// (presentiel_reservations). Le montant est fourni par la route appelante, qui
// le lit en base ; il n'est jamais accepté du navigateur. Quand le paiement est
// confirmé, l'accès est ouvert dans la même transaction et le message WhatsApp
// de confirmation part une seule fois.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { dateEvenement } from '@/lib/events/rules'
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

export type CibleType = 'formation_enrollment' | 'presentiel_reservation'

const TABLES: Record<CibleType, string> = {
  formation_enrollment: 'formation_enrollments',
  presentiel_reservation: 'presentiel_reservations',
}
/** Marque le type d'inscription dans la référence envoyée au prestataire. */
const REFERENCE_CODES: Record<CibleType, string> = {
  formation_enrollment: 'FE',
  presentiel_reservation: 'PR',
}

const REUSE_PENDING_MINUTES = 50
const RECONCILE_MIN_AGE_MINUTES = 2
const RECONCILE_BATCH = 40
const RECONCILE_BUDGET_MS = 200_000
const COLUMNS = 'id, cible_type, cible_id, bill_id, montant, statut, created_at'

interface PaiementRow {
  id: string
  cible_type: CibleType
  cible_id: string
  bill_id: string
  montant: number
  statut: PaymentStatus
  created_at: string
}

type Admin = ReturnType<typeof createAdminClient>

const ageMinutes = (row: PaiementRow) => (Date.now() - new Date(row.created_at).getTime()) / 60_000

function logPaiement(step: string, error: unknown): void {
  // WHY: jamais l'objet d'erreur complet — il peut contenir des en-têtes.
  const detail = error instanceof EbillingError ? `${error.kind} ${error.status ?? ''} ${error.step ? `(${error.step}) ` : ''}${error.message}` : 'erreur interne'
  console.error(`[paiement] ${step}: ${detail}`)
}

/** Message WhatsApp de confirmation, identique à celui d'une validation par l'équipe. */
async function notifier(admin: Admin, row: PaiementRow): Promise<void> {
  try {
    if (row.cible_type === 'formation_enrollment') {
      const { data } = await admin
        .from('formation_enrollments')
        .select('phone, formations(titre, slug)')
        .eq('id', row.cible_id)
        .maybeSingle()
      const formation = (data?.formations ?? null) as unknown as { titre: string; slug: string } | null
      if (data?.phone && formation) {
        const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
        await sendWhatsApp(
          data.phone as string,
          `🎉 Paiement confirmé, accès ouvert !\nVotre formation *${formation.titre}* est disponible.\n▶️ Commencez ici : ${baseUrl}/formations/${formation.slug}/suivre\n— Studia Academy`,
        )
      }
      revalidatePath('/admin/formations/inscriptions')
      if (formation) revalidatePath(`/formations/en-ligne/${formation.slug}`)
      return
    }

    const { data: resa } = await admin
      .from('presentiel_reservations')
      .select('phone, prenom, session_id')
      .eq('id', row.cible_id)
      .maybeSingle()
    if (!resa) return
    const { data: evenement } = await admin
      .from('presentiel_sessions')
      .select('titre, date_debut, lieu, ville')
      .eq('id', resa.session_id)
      .maybeSingle()
    if (resa.phone && evenement) {
      const ou = (evenement.lieu as string | null) || (evenement.ville as string | null) || 'Libreville'
      await sendWhatsApp(
        resa.phone as string,
        `✅ Bonjour ${resa.prenom}, votre paiement est reçu et votre place est confirmée pour *${evenement.titre}*.\n📅 ${dateEvenement(evenement.date_debut as string)}\n📍 ${ou}\nÀ très vite !\n— Studia Academy`,
      )
    }
    revalidatePath('/admin/evenements')
    revalidatePath('/formations/presentiel')
  } catch {
    // L'accès est ouvert même si le message ou le rafraîchissement échoue.
    console.error(`[paiement] notification impossible pour ${row.id}`)
  }
}

/**
 * Confirme un paiement vu « payé » chez le prestataire. Idempotent : la
 * fonction SQL ne modifie rien si le paiement est déjà confirmé, et le message
 * ne part que si elle vient réellement d'ouvrir l'accès.
 */
async function confirm(admin: Admin, row: PaiementRow, referencePsp: string | null): Promise<void> {
  const { data: cible } = await admin
    .from(TABLES[row.cible_type])
    .select('payment_amount_fcfa')
    .eq('id', row.cible_id)
    .maybeSingle()
  const expected = typeof cible?.payment_amount_fcfa === 'number' ? cible.payment_amount_fcfa : null
  // WHY: l'argent est encaissé quoi qu'il arrive ; un écart de montant ne
  // devient pas un échec mais un dossier « à régulariser » pour l'équipe.
  const note = amountMatches(row.montant, expected)
    ? null
    : `Montant facturé ${row.montant} FCFA, montant attendu ${expected ?? 'inconnu'}`

  const { data, error } = await admin.rpc('confirmer_paiement_mobile_money', {
    p_paiement_id: row.id,
    p_reference_psp: referencePsp,
    p_note: note,
  })
  if (error) throw new Error(`confirmer_paiement_mobile_money: ${error.code ?? ''}`)
  if (data === 'confirme') await notifier(admin, row)
  if (data === 'a_regulariser') console.warn(`[paiement] ${row.id} à régulariser`)
}

export interface StartTargetPaymentInput {
  cibleType: CibleType
  cibleId: string
  /** Montant lu en base par la route (jamais celui du formulaire). */
  montant: number
  description: string
  payerMsisdn: string
  method: MobileMoneyMethod
  payerLastName: string
  payerFirstName?: string
  payerEmail?: string | null
}

export type StartTargetPaymentResult =
  | { ok: true; paiementId: string; statut: PaymentStatus }
  | { ok: false; error: string; paiementId?: string }

const INDISPONIBLE = 'Le paiement Mobile Money est momentanément indisponible. Réessayez dans un instant ou choisissez les espèces.'

/**
 * Lance (ou relance) le paiement d'une inscription : facture, trace en base,
 * puis demande de validation sur le téléphone du payeur.
 *
 * @example
 * await startTargetPayment({ cibleType: 'formation_enrollment', cibleId, montant: 25000,
 *   description: 'Formation Excel', payerMsisdn: '077123456', method: 'airtel_money', payerLastName: 'Nom' })
 */
export async function startTargetPayment(input: StartTargetPaymentInput): Promise<StartTargetPaymentResult> {
  const admin = createAdminClient()
  const pendingQuery = () =>
    admin
      .from('paiements_mobile_money')
      .select(COLUMNS)
      .eq('cible_type', input.cibleType)
      .eq('cible_id', input.cibleId)
      .eq('statut', 'en_attente')
      .maybeSingle()

  let paiement = (await pendingQuery()).data as PaiementRow | null

  try {
    if (paiement) {
      // Une facture existe déjà : on vérifie d'abord qu'elle n'a pas été payée
      // entre-temps, pour ne jamais redemander un paiement déjà fait.
      const bill = await getBillState(paiement.bill_id)
      if (readBillState(bill.state) === 'paye') {
        await confirm(admin, paiement, bill.psTransactionId)
        return { ok: true, paiementId: paiement.id, statut: 'paye' }
      }
      if (ageMinutes(paiement) >= REUSE_PENDING_MINUTES || !amountMatches(paiement.montant, input.montant)) {
        await admin
          .from('paiements_mobile_money')
          .update({ statut: 'echec', updated_at: new Date().toISOString() })
          .eq('id', paiement.id)
          .eq('statut', 'en_attente')
        paiement = null
      }
    }

    if (!paiement) {
      const reference = buildReference(`${REFERENCE_CODES[input.cibleType]}-${input.cibleId.slice(0, 8)}`)
      const billId = await createInvoice({
        amount: input.montant,
        reference,
        description: input.description,
        payerMsisdn: input.payerMsisdn,
        payerLastName: input.payerLastName,
        payerFirstName: input.payerFirstName,
        payerEmail: input.payerEmail ?? process.env.EBILLING_DEFAULT_PAYER_EMAIL ?? '',
      })
      // WHY: trace écrite AVANT la demande sur le téléphone — sans elle un
      // paiement ne pourrait pas être rapproché de son inscription.
      const inserted = await admin
        .from('paiements_mobile_money')
        .insert({
          cible_type: input.cibleType,
          cible_id: input.cibleId,
          bill_id: billId,
          reference,
          montant: input.montant,
          methode: input.method,
          payer_msisdn: input.payerMsisdn,
        })
        .select(COLUMNS)
        .single()
      if (inserted.error) {
        // 23505 : une autre requête vient de créer la facture en attente.
        paiement = inserted.error.code === '23505' ? ((await pendingQuery()).data as PaiementRow | null) : null
        if (!paiement) {
          console.error(`[paiement] enregistrement impossible: ${inserted.error.code ?? ''}`)
          return { ok: false, error: INDISPONIBLE }
        }
      } else {
        paiement = inserted.data as PaiementRow
      }
    } else {
      await admin
        .from('paiements_mobile_money')
        .update({ methode: input.method, payer_msisdn: input.payerMsisdn, updated_at: new Date().toISOString() })
        .eq('id', paiement.id)
    }
  } catch (error) {
    logPaiement('création de facture', error)
    return { ok: false, error: INDISPONIBLE }
  }

  try {
    await sendUssdPush(paiement.bill_id, input.method, input.payerMsisdn)
  } catch (error) {
    logPaiement('demande sur le téléphone', error)
    return {
      ok: false,
      paiementId: paiement.id,
      error: 'La demande n’a pas pu être envoyée sur ce numéro. Vérifiez le numéro et l’opérateur, puis réessayez.',
    }
  }
  return { ok: true, paiementId: paiement.id, statut: 'en_attente' }
}

/**
 * État d'un paiement pour le polling. Ne rappelle le prestataire que si le
 * paiement est encore en attente ; une erreur laisse l'état inchangé.
 */
export async function refreshTargetPayment(paiementId: string): Promise<PaymentStatus | null> {
  const admin = createAdminClient()
  const { data } = await admin.from('paiements_mobile_money').select(COLUMNS).eq('id', paiementId).maybeSingle()
  const row = data as PaiementRow | null
  if (!row) return null
  if (row.statut !== 'en_attente') return row.statut

  try {
    const bill = await getBillState(row.bill_id)
    if (readBillState(bill.state) !== 'paye') return 'en_attente'
    await confirm(admin, row, bill.psTransactionId)
    return 'paye'
  } catch (error) {
    logPaiement('lecture d’état', error)
    return 'en_attente'
  }
}

export interface TargetReconcileReport {
  checked: number
  confirmed: number
  failed: number
  errors: number
}

/**
 * Réconciliation planifiée : relit les paiements en attente (page fermée
 * avant la confirmation) et les échecs récents (paiement tardif).
 * Le verrou contre les exécutions simultanées est pris par la route appelante.
 */
export async function reconcileTargetPayments(): Promise<TargetReconcileReport> {
  const report: TargetReconcileReport = { checked: 0, confirmed: 0, failed: 0, errors: 0 }
  const admin = createAdminClient()
  const now = Date.now()
  const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString()
  const [pending, lateFailures] = await Promise.all([
    admin.from('paiements_mobile_money').select(COLUMNS).eq('statut', 'en_attente').lt('created_at', iso(RECONCILE_MIN_AGE_MINUTES)).order('created_at').limit(RECONCILE_BATCH),
    admin.from('paiements_mobile_money').select(COLUMNS).eq('statut', 'echec').gt('created_at', iso(LATE_PAYMENT_WINDOW_HOURS * 60)).order('created_at', { ascending: false }).limit(RECONCILE_BATCH),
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
          .from('paiements_mobile_money')
          .update({ statut: 'echec', notes: `Non payé après ${FAILURE_AFTER_MINUTES} min`, updated_at: new Date().toISOString() })
          .eq('id', row.id)
          .eq('statut', 'en_attente')
        report.failed += 1
      }
    } catch (error) {
      logPaiement('réconciliation', error)
      report.errors += 1
    }
  }
  return report
}
