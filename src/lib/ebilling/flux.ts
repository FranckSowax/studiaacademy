// ============================================
// Paiement Mobile Money via le portail — déroulé commun, serveur uniquement
// ============================================
// Lancer un paiement, le vérifier, réconcilier les lignes laissées en attente.
// Deux tables suivent le même déroulé (fia_paiements, paiements_mobile_money) :
// chacune fournit un `Depot` qui dit où lire le montant attendu, quelle
// fonction SQL confirme, et quoi faire une fois l'accès ouvert.

import { createAdminClient } from '@/lib/supabase/admin'
import { PortailError, lancerPaiementPortail, lireStatutPortail, nouvelleReference } from './client'
import {
  EXPIRATION_MINUTES,
  FENETRE_TARDIVE_MINUTES,
  MONTANT_MAX,
  MONTANT_MIN,
  amountMatches,
  decideVerification,
  isAmountPayable,
  methodFromPaymentSystem,
  publicStatus,
  type PaymentStatus,
  type StatutPublic,
} from './rules'

export type Admin = ReturnType<typeof createAdminClient>

export interface LignePaiement {
  id: string
  reference: string
  bill_id: string | null
  post_url: string | null
  montant: number
  statut: PaymentStatus
  a_regulariser: boolean
  created_at: string
}

export const COLONNES_LIGNE = 'id, reference, bill_id, post_url, montant, statut, a_regulariser, created_at'

export interface Depot<L extends LignePaiement = LignePaiement> {
  table: 'fia_paiements' | 'paiements_mobile_money'
  colonnes: string
  /** Fonction SQL qui confirme le paiement et ouvre l'accès dans la même transaction. */
  rpc: 'fia_confirmer_paiement' | 'confirmer_paiement_mobile_money'
  /** Étiquette des lignes de journal. */
  journal: string
  /** Montant que le serveur recalcule aujourd'hui pour ce dossier. */
  montantAttendu(admin: Admin, ligne: L): Promise<number | null>
  /** Appelé une seule fois, quand la confirmation vient d'ouvrir l'accès. */
  apresConfirmation?(admin: Admin, ligne: L): Promise<void>
  /**
   * Appelé quand une ligne en attente passe en échec (refus, expiration,
   * facture non créée, remplacement). Ne doit pas lever.
   */
  apresEchec?(admin: Admin, ligne: L): Promise<void>
  /** Page du site où renvoyer la personne après la vérification. */
  retour(admin: Admin, ligne: L): Promise<string>
}

/** Une facture en attente plus ancienne n'est plus rouverte : on en crée une autre. */
const REUTILISATION_MINUTES = 50
/** Ancienneté minimale avant qu'une réconciliation relise un paiement en attente. */
const RECONCILE_MIN_AGE_MINUTES = 2
const RECONCILE_BATCH = 40

const ageMinutes = (ligne: LignePaiement) => (Date.now() - new Date(ligne.created_at).getTime()) / 60_000

/** Une ligne en attente peut-elle encore servir à payer ce montant ? */
function reutilisable(ligne: LignePaiement, montant: number): boolean {
  return Boolean(ligne.bill_id && ligne.post_url) && ligne.montant === montant && ageMinutes(ligne) < REUTILISATION_MINUTES
}

export function journalPortail(journal: string, step: string, error: unknown): void {
  // WHY: jamais l'objet d'erreur complet — uniquement le type, le statut HTTP et l'appel en cause.
  const detail =
    error instanceof PortailError
      ? `${error.kind} ${error.status ?? ''} ${error.step ? `(${error.step}) ` : ''}${error.message}`
      : 'erreur interne'
  console.error(`[${journal}] ${step}: ${detail}`)
}

/** Ligne de paiement d'une référence, ou null. */
export async function trouverLigne<L extends LignePaiement>(
  admin: Admin,
  depot: Depot<L>,
  reference: string,
): Promise<L | null> {
  const { data } = await admin.from(depot.table).select(depot.colonnes).eq('reference', reference).maybeSingle()
  return (data as unknown as L | null) ?? null
}

/**
 * Vérifie une ligne auprès du portail et applique la décision. C'est le seul
 * chemin qui confirme un paiement : page de retour, relance et tâche de fond
 * passent tous par ici.
 *
 * WHY: livraison unique — la fonction SQL ne modifie la ligne que si elle est
 * encore « en attente » ou « échec » ; deux vérifications simultanées n'ouvrent
 * l'accès et n'envoient le message qu'une fois.
 *
 * Lève une erreur si le portail ne répond pas : l'appelant laisse la ligne
 * telle quelle (jamais d'échec déduit d'un silence).
 */
export async function verifierLigne<L extends LignePaiement>(
  admin: Admin,
  depot: Depot<L>,
  ligne: L,
): Promise<StatutPublic> {
  if (ligne.statut !== 'en_attente' && ligne.statut !== 'echec') {
    return publicStatus(ligne.statut, ligne.a_regulariser)
  }

  const etat = await lireStatutPortail(ligne.reference)
  const decision = decideVerification({
    statut: ligne.statut,
    issue: etat.issue,
    montantPaye: etat.montant,
    montant: ligne.montant,
    ageMinutes: ageMinutes(ligne),
  })
  if (decision === 'rien') return publicStatus(ligne.statut, ligne.a_regulariser)

  const maintenant = new Date().toISOString()
  if (decision === 'echec' || decision === 'expirer') {
    const maj = await admin
      .from(depot.table)
      .update({
        statut: 'echec',
        notes: decision === 'expirer' ? `Non payé après ${EXPIRATION_MINUTES} min` : 'Paiement refusé ou annulé',
        updated_at: maintenant,
      })
      .eq('id', ligne.id)
      .eq('statut', 'en_attente')
      .select('id')
    // WHY: seulement si la ligne vient bien de passer en échec — une relecture
    // d'un échec déjà enregistré ne déclenche rien une seconde fois.
    if (maj.data?.length) await depot.apresEchec?.(admin, ligne).catch(() => undefined)
    return 'failed'
  }

  // Payé. Un montant insuffisant ou un prix modifié entre-temps n'ouvre pas
  // l'accès : le dossier est signalé à l'équipe (« à régulariser »).
  const attendu = await depot.montantAttendu(admin, ligne)
  const note =
    decision === 'a_verifier'
      ? `Montant payé ${etat.montant ?? 'inconnu'} FCFA, montant facturé ${ligne.montant}`
      : amountMatches(ligne.montant, attendu)
        ? null
        : `Montant facturé ${ligne.montant} FCFA, montant attendu ${attendu ?? 'inconnu'}`

  // Trace utile en cas de litige : montant réellement payé, opérateur, réponse brute.
  const trace: Record<string, unknown> = {
    montant_paye: etat.montant === null ? null : Math.round(etat.montant),
    reponse_psp: etat.brut,
    updated_at: maintenant,
  }
  const methode = methodFromPaymentSystem(etat.paymentSystem)
  if (methode) trace.methode = methode
  const tracee = await admin.from(depot.table).update(trace).eq('id', ligne.id)
  if (tracee.error) console.error(`[${depot.journal}] trace du paiement ${ligne.id}: ${tracee.error.code ?? ''}`)

  const { data, error } = await admin.rpc(depot.rpc, {
    p_paiement_id: ligne.id,
    p_reference_psp: etat.transactionId,
    p_note: note,
  })
  if (error) throw new Error(`${depot.rpc}: ${error.code ?? ''}`)
  if (data === 'confirme') {
    await depot.apresConfirmation?.(admin, ligne)
    return 'success'
  }
  if (data === 'a_regulariser') {
    console.warn(`[${depot.journal}] paiement ${ligne.id} à régulariser`)
    return 'a_verifier'
  }
  // « deja » : une autre vérification vient de conclure ; on relit son résultat.
  const { data: relue } = await admin.from(depot.table).select('statut, a_regulariser').eq('id', ligne.id).maybeSingle()
  return relue ? publicStatus(relue.statut as PaymentStatus, relue.a_regulariser === true) : 'success'
}

export interface LancementInput {
  /** Colonnes qui désignent le dossier réglé (ex. `{ inscription_id }`). */
  cible: Record<string, string>
  /** Montant lu en base par l'appelant, jamais celui du formulaire. */
  montant: number
  description: string
  payeur: { telephone?: string | null; nom: string; email?: string | null; userId?: string | null }
}

export type LancementResult =
  | { ok: true; paiementId: string; reference: string; statut: StatutPublic }
  | { ok: false; motif: 'montant' | 'indisponible'; error: string }

const INDISPONIBLE =
  'Le paiement Mobile Money est momentanément indisponible. Réessayez dans un instant ou choisissez un autre mode de paiement.'

/**
 * Lance (ou rouvre) le paiement d'un dossier.
 *
 * 1. Une ligne en attente existe : on vérifie d'abord qu'elle n'a pas été
 *    payée entre-temps. Encore valable pour le même montant, elle est rouverte
 *    (anti double clic, pas de seconde facture). Sinon elle passe en échec.
 * 2. Nouvelle référence, ligne « en attente » écrite AVANT tout appel au
 *    portail, puis inscription et facture.
 */
export async function lancerLigne<L extends LignePaiement>(
  admin: Admin,
  depot: Depot<L>,
  input: LancementInput,
): Promise<LancementResult> {
  if (!isAmountPayable(input.montant)) {
    return {
      ok: false,
      motif: 'montant',
      error: `Le Mobile Money accepte les montants de ${MONTANT_MIN} à ${new Intl.NumberFormat('fr-FR').format(MONTANT_MAX)} FCFA. Choisissez un autre mode de paiement.`,
    }
  }

  const enAttente = async () => {
    let requete = admin.from(depot.table).select(depot.colonnes).eq('statut', 'en_attente')
    for (const [colonne, valeur] of Object.entries(input.cible)) requete = requete.eq(colonne, valeur)
    return ((await requete.maybeSingle()).data as unknown as L | null) ?? null
  }
  const ouverte = (ligne: L, statut: StatutPublic): LancementResult => ({
    ok: true,
    paiementId: ligne.id,
    reference: ligne.reference,
    statut,
  })

  const existante = await enAttente()
  if (existante) {
    let statut: StatutPublic = 'pending'
    try {
      statut = await verifierLigne(admin, depot, existante)
    } catch (error) {
      journalPortail(depot.journal, 'vérification avant relance', error)
    }
    if (statut === 'success' || statut === 'a_verifier') return ouverte(existante, statut)
    if (statut === 'pending') {
      if (reutilisable(existante, input.montant)) return ouverte(existante, 'pending')
      const maj = await admin
        .from(depot.table)
        .update({ statut: 'echec', notes: 'Remplacé par une nouvelle tentative', updated_at: new Date().toISOString() })
        .eq('id', existante.id)
        .eq('statut', 'en_attente')
        .select('id')
      if (maj.data?.length) await depot.apresEchec?.(admin, existante).catch(() => undefined)
    }
  }

  const reference = nouvelleReference()
  const inseree = await admin
    .from(depot.table)
    .insert({ ...input.cible, reference, montant: input.montant })
    .select(depot.colonnes)
    .single()
  if (inseree.error) {
    // 23505 : une autre requête vient de créer la ligne en attente (double clic).
    const concurrente = inseree.error.code === '23505' ? await enAttente() : null
    if (concurrente && reutilisable(concurrente, input.montant)) return ouverte(concurrente, 'pending')
    console.error(`[${depot.journal}] enregistrement impossible: ${inseree.error.code ?? ''}`)
    return { ok: false, motif: 'indisponible', error: INDISPONIBLE }
  }
  const ligne = inseree.data as unknown as L

  try {
    const facture = await lancerPaiementPortail({
      reference,
      amount: input.montant,
      description: input.description,
      payerPhone: input.payeur.telephone,
      payerName: input.payeur.nom,
      payerEmail: input.payeur.email,
      userId: input.payeur.userId,
    })
    const enregistree = await admin
      .from(depot.table)
      .update({ bill_id: facture.billId, post_url: facture.postUrl, updated_at: new Date().toISOString() })
      .eq('id', ligne.id)
    if (enregistree.error) throw new Error('facture non enregistrée')
  } catch (error) {
    journalPortail(depot.journal, 'création de facture', error)
    // WHY: en échec plutôt que supprimée — si la facture existe malgré l'erreur,
    // la réconciliation la retrouve par sa référence pendant la fenêtre tardive.
    const maj = await admin
      .from(depot.table)
      .update({ statut: 'echec', notes: 'Facture non créée', updated_at: new Date().toISOString() })
      .eq('id', ligne.id)
      .eq('statut', 'en_attente')
      .select('id')
    if (maj.data?.length) await depot.apresEchec?.(admin, ligne).catch(() => undefined)
    return { ok: false, motif: 'indisponible', error: INDISPONIBLE }
  }
  return ouverte(ligne, 'pending')
}

export interface ReconcileReport {
  checked: number
  confirmed: number
  failed: number
  errors: number
}

/**
 * Réconciliation planifiée : sans clés, notre serveur ne reçoit aucune
 * notification — c'est cette tâche qui confirme les paiements faits après la
 * fermeture de la page, et qui fait expirer les factures abandonnées.
 * Relit les lignes en attente et les échecs récents (paiement tardif).
 */
export async function reconcilierDepot<L extends LignePaiement>(
  admin: Admin,
  depot: Depot<L>,
  budgetMs: number,
): Promise<ReconcileReport> {
  const report: ReconcileReport = { checked: 0, confirmed: 0, failed: 0, errors: 0 }
  const debut = Date.now()
  const iso = (minutesAgo: number) => new Date(debut - minutesAgo * 60_000).toISOString()
  const [enAttente, echecsRecents] = await Promise.all([
    admin
      .from(depot.table)
      .select(depot.colonnes)
      .eq('statut', 'en_attente')
      .lt('created_at', iso(RECONCILE_MIN_AGE_MINUTES))
      .order('created_at')
      .limit(RECONCILE_BATCH),
    admin
      .from(depot.table)
      .select(depot.colonnes)
      .eq('statut', 'echec')
      .gt('created_at', iso(FENETRE_TARDIVE_MINUTES))
      .order('created_at', { ascending: false })
      .limit(RECONCILE_BATCH),
  ])
  const lignes = [...(enAttente.data ?? []), ...(echecsRecents.data ?? [])] as unknown as L[]

  for (const ligne of lignes) {
    if (Date.now() - debut > budgetMs) break
    report.checked += 1
    try {
      const statut = await verifierLigne(admin, depot, ligne)
      if (statut === 'success' || statut === 'a_verifier') report.confirmed += 1
      else if (statut === 'failed' && ligne.statut === 'en_attente') report.failed += 1
    } catch (error) {
      journalPortail(depot.journal, 'réconciliation', error)
      report.errors += 1
    }
  }
  return report
}
