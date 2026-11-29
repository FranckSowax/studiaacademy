// ============================================
// Paiement des inscriptions Formations IA — serveur uniquement
// ============================================
// Le déroulé (lancer, vérifier, réconcilier) est dans `flux.ts` ; ce fichier
// dit seulement ce qui est propre aux dossiers Formations IA. Le montant vient
// toujours de fia_formations (computeFiaLine), jamais du navigateur.

import { createAdminClient } from '@/lib/supabase/admin'
import { computeFiaLine } from '@/lib/formations-ia-pricing'
import { consumeRateLimit, type RateLimitRule } from '@/lib/security/rate-limit'
import {
  COLONNES_LIGNE,
  lancerLigne,
  reconcilierDepot,
  type Admin,
  type Depot,
  type LignePaiement,
  type ReconcileReport,
} from './flux'
import type { StatutPublic } from './rules'

/** Quotas propres au paiement (clé → règle), consommés par les routes. */
export const PAYMENT_RATE_LIMITS = {
  /** Lancements de paiement depuis une même IP. */
  startPerIp: { limit: 10, windowSeconds: 3600 },
  /** Lectures de statut depuis une même IP (polling à 3 s pendant 5 min = 100 appels). */
  statusPerIp: { limit: 300, windowSeconds: 600 },
  /** Vérifications au portail pour une même référence : une toutes les 3 s au plus. */
  verifyPerReference: { limit: 1, windowSeconds: 3 },
  /** Une seule réconciliation à la fois. */
  reconcileLock: { limit: 1, windowSeconds: 120 },
} as const satisfies Record<string, RateLimitRule>

const RECONCILE_BUDGET_MS = 120_000

interface FiaLigne extends LignePaiement {
  inscription_id: string
}

interface InscriptionRow {
  id: string
  code_public: string
  type: 'individuel' | 'entreprise'
  nb_participants: number
  nom: string
  prenom: string
  email: string | null
  telephone_whatsapp: string | null
  statut: 'en_attente_paiement' | 'payee' | 'annulee'
  fia_sessions: {
    date: string | null
    fia_formations: { slug: string; titre: string; prix_fcfa: number | null; prix_groupe_fcfa: number | null } | null
  } | null
}

const INSCRIPTION_COLUMNS =
  'id, code_public, type, nb_participants, nom, prenom, email, telephone_whatsapp, statut, fia_sessions(date, fia_formations(slug, titre, prix_fcfa, prix_groupe_fcfa))'

function expectedAmount(inscription: InscriptionRow): number | null {
  const formation = inscription.fia_sessions?.fia_formations
  if (!formation) return null
  return computeFiaLine(
    { prixFcfa: formation.prix_fcfa, prixGroupeFcfa: formation.prix_groupe_fcfa },
    inscription.type,
    inscription.nb_participants,
  ).total
}

async function inscriptionDe(admin: Admin, inscriptionId: string): Promise<InscriptionRow | null> {
  const { data } = await admin.from('fia_inscriptions').select(INSCRIPTION_COLUMNS).eq('id', inscriptionId).maybeSingle()
  return (data as unknown as InscriptionRow | null) ?? null
}

/** Dépôt des paiements Formations IA (table fia_paiements). */
export const depotFia: Depot<FiaLigne> = {
  table: 'fia_paiements',
  colonnes: `${COLONNES_LIGNE}, inscription_id`,
  rpc: 'fia_confirmer_paiement',
  journal: 'paiement-fia',
  async montantAttendu(admin, ligne) {
    const inscription = await inscriptionDe(admin, ligne.inscription_id)
    return inscription ? expectedAmount(inscription) : null
  },
  async retour(admin, ligne) {
    const inscription = await inscriptionDe(admin, ligne.inscription_id)
    const formation = inscription?.fia_sessions?.fia_formations
    if (!inscription || !formation) return '/formations-ia'
    const params = new URLSearchParams({
      code: inscription.code_public,
      f: formation.slug,
      type: inscription.type,
      nb: String(inscription.nb_participants),
    })
    if (inscription.fia_sessions?.date) params.set('d', inscription.fia_sessions.date)
    return `/formations-ia/merci?${params.toString()}`
  },
}

export type StartPaymentResult =
  | { ok: true; paiementId: string; reference: string; statut: StatutPublic }
  | { ok: false; status: number; error: string }

/**
 * Lance (ou rouvre) le paiement d'une inscription Formations IA.
 *
 * @example
 * const r = await startPayment('STU-F1-0001')
 * if (r.ok) redirect(cheminPortail(r.reference))
 */
export async function startPayment(code: string): Promise<StartPaymentResult> {
  const admin = createAdminClient()
  const { data } = await admin.from('fia_inscriptions').select(INSCRIPTION_COLUMNS).eq('code_public', code).maybeSingle()
  const inscription = data as unknown as InscriptionRow | null
  if (!inscription) return { ok: false, status: 404, error: 'Inscription introuvable.' }
  if (inscription.statut === 'payee') return { ok: false, status: 409, error: 'Ce dossier est déjà réglé.' }
  if (inscription.statut === 'annulee') return { ok: false, status: 409, error: 'Ce dossier a été annulé.' }

  const amount = expectedAmount(inscription)
  if (amount === null) return { ok: false, status: 400, error: 'Cette formation est sur devis.' }

  const result = await lancerLigne(admin, depotFia, {
    cible: { inscription_id: inscription.id },
    montant: amount,
    description: `Inscription ${inscription.code_public} — ${inscription.fia_sessions?.fia_formations?.titre ?? 'Formation IA'}`,
    payeur: {
      telephone: inscription.telephone_whatsapp,
      nom: `${inscription.prenom} ${inscription.nom}`.trim(),
      email: inscription.email,
      userId: inscription.code_public,
    },
  })
  if (!result.ok) return { ok: false, status: result.motif === 'montant' ? 400 : 502, error: result.error }
  return result
}

export interface FiaReconcileReport extends ReconcileReport {
  skipped?: 'deja_en_cours'
}

/**
 * Réconciliation planifiée des paiements Formations IA. Prend le verrou qui
 * empêche deux réconciliations simultanées (toutes tables confondues).
 */
export async function reconcilePayments(): Promise<FiaReconcileReport> {
  if (!(await consumeRateLimit('paiement:reconcile', PAYMENT_RATE_LIMITS.reconcileLock))) {
    return { checked: 0, confirmed: 0, failed: 0, errors: 0, skipped: 'deja_en_cours' }
  }
  return reconcilierDepot(createAdminClient(), depotFia, RECONCILE_BUDGET_MS)
}
