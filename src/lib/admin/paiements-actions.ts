'use server'

// ============================================
// Actions admin sur un paiement Mobile Money
// ============================================
// Revérifier auprès du portail, régulariser (ouvrir l'accès), classer sans
// suite, marquer remboursé. Chaque action vérifie le rôle admin elle-même.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { PortailError } from '@/lib/ebilling/client'
import { depotFia } from '@/lib/ebilling/fia-paiement'
import { verifierLigne, type Depot, type LignePaiement } from '@/lib/ebilling/flux'
import { depotInscriptions } from '@/lib/ebilling/paiement-cible'
import type { StatutPublic } from '@/lib/ebilling/rules'
import { DEJA_TRAITE, lireMotif, messageErreurSql } from './paiements-actions-regles'
import type { OriginePaiement } from './paiements-regles'

export type ResultatPaiement = { success: true; message: string } | { success: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const depotDe = (origine: OriginePaiement): Depot<LignePaiement> =>
  (origine === 'fia' ? depotFia : depotInscriptions) as Depot<LignePaiement>

const estOrigine = (valeur: unknown): valeur is OriginePaiement => valeur === 'inscription' || valeur === 'fia'

/** Vrai si le paiement (registre `paiements_mobile_money`) règle un cadeau. */
async function estPaiementCadeau(paiementId: string): Promise<boolean> {
  const { data } = await createAdminClient().from('paiements_mobile_money').select('cible_type').eq('id', paiementId).maybeSingle()
  return (data as { cible_type?: string } | null)?.cible_type === 'cadeau'
}

function revalider(): void {
  revalidatePath('/admin/paiements')
  revalidatePath('/admin/formations/inscriptions')
  revalidatePath('/admin/evenements')
}

const RESULTATS_VERIFICATION: Record<StatutPublic, string> = {
  success: 'Paiement confirmé : l’accès est ouvert.',
  a_verifier: 'Paiement reçu, mais l’accès n’a pas été ouvert : il est maintenant « à régulariser ».',
  failed: 'Le portail indique que ce paiement n’a pas abouti.',
  pending: 'Toujours en attente côté portail.',
}

/**
 * Interroge le portail tout de suite pour un paiement en attente ou en échec.
 *
 * @example
 * await reverifierPaiement('inscription', paiementId)
 */
export async function reverifierPaiement(origine: OriginePaiement, paiementId: string): Promise<ResultatPaiement> {
  await requireAdmin()
  if (!estOrigine(origine) || !UUID_RE.test(paiementId)) return { success: false, error: 'Paiement introuvable.' }

  const admin = createAdminClient()
  const depot = depotDe(origine)
  const { data } = await admin.from(depot.table).select(depot.colonnes).eq('id', paiementId).maybeSingle()
  const ligne = data as unknown as LignePaiement | null
  if (!ligne) return { success: false, error: 'Paiement introuvable.' }

  try {
    const statut = await verifierLigne(admin, depot, ligne)
    revalider()
    return { success: true, message: RESULTATS_VERIFICATION[statut] }
  } catch (error) {
    // WHY: un portail muet ne dit rien du paiement ; le statut reste inchangé.
    console.error(`[admin-paiements] revérification: ${error instanceof PortailError ? error.kind : 'erreur interne'}`)
    return { success: false, error: 'Le portail ne répond pas. Réessayez dans un instant.' }
  }
}

async function regulariser(
  origine: OriginePaiement,
  paiementId: string,
  motifBrut: string,
  ouvrir: boolean,
): Promise<ResultatPaiement> {
  const { userId } = await requireAdmin()
  if (!estOrigine(origine) || !UUID_RE.test(paiementId)) return { success: false, error: 'Paiement introuvable.' }
  const motif = lireMotif(motifBrut)
  if (!motif) return { success: false, error: 'Indiquez un motif.' }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('admin_regulariser_paiement', {
    p_origine: origine,
    p_paiement_id: paiementId,
    p_admin: userId,
    p_motif: `${ouvrir ? 'Régularisé' : 'Classé sans suite'} : ${motif}`,
    p_ouvrir: ouvrir,
  })
  if (error) return { success: false, error: messageErreurSql(error.message) }
  if (data !== 'ok') return { success: false, error: DEJA_TRAITE }

  let message = ouvrir ? 'Accès ouvert.' : 'Paiement classé sans suite.'
  if (ouvrir && origine === 'inscription') {
    // Même message WhatsApp que lors d'une confirmation automatique.
    const depot = depotDe(origine)
    const { data: relue } = await admin.from(depot.table).select(depot.colonnes).eq('id', paiementId).maybeSingle()
    if (relue) await depot.apresConfirmation?.(admin, relue as unknown as LignePaiement)
    // WHY: pour un cadeau, apresConfirmation passe par envoyerCadeau (le cadeau
    // vient d'être mis « payé » par la fonction SQL) ; ce message-ci n'a rien
    // à voir avec le WhatsApp d'une inscription.
    message =
      (relue as { cible_type?: string } | null)?.cible_type === 'cadeau'
        ? 'Paiement régularisé : les cadeaux sont envoyés aux bénéficiaires.'
        : 'Accès ouvert. Un message WhatsApp est envoyé si le numéro est connu : vérifiez qu’il est bien arrivé.'
  }
  revalider()
  return { success: true, message }
}

/**
 * Ouvre l'accès d'un paiement « à régulariser », après contrôle par l'admin.
 *
 * @example
 * await regulariserPaiement('inscription', paiementId, 'Montant vérifié dans le portail')
 */
export async function regulariserPaiement(
  origine: OriginePaiement,
  paiementId: string,
  motif: string,
): Promise<ResultatPaiement> {
  return regulariser(origine, paiementId, motif, true)
}

/** Lève le signalement « à régulariser » sans toucher au dossier. */
export async function classerPaiement(
  origine: OriginePaiement,
  paiementId: string,
  motif: string,
): Promise<ResultatPaiement> {
  return regulariser(origine, paiementId, motif, false)
}

/**
 * Note qu'un paiement a été remboursé (le remboursement se fait hors de
 * Studia) et retire l'accès, la réservation ou le dossier qu'il réglait.
 *
 * @example
 * await rembourserPaiement('inscription', paiementId, 'Double paiement')
 */
export async function rembourserPaiement(
  origine: OriginePaiement,
  paiementId: string,
  motifBrut: string,
): Promise<ResultatPaiement> {
  const { userId } = await requireAdmin()
  if (!estOrigine(origine) || !UUID_RE.test(paiementId)) return { success: false, error: 'Paiement introuvable.' }
  const motif = lireMotif(motifBrut)
  if (!motif) return { success: false, error: 'Indiquez un motif.' }

  const { data, error } = await createAdminClient().rpc('admin_rembourser_paiement', {
    p_origine: origine,
    p_paiement_id: paiementId,
    p_admin: userId,
    p_motif: motif,
  })
  if (error) return { success: false, error: messageErreurSql(error.message) }
  if (data !== 'ok' && data !== 'ok_sans_retrait') return { success: false, error: DEJA_TRAITE }
  revalider()
  revalidatePath('/formations/presentiel')
  // WHY: un cadeau ne retire pas d'accès d'office — les liens non activés sont
  // annulés, les cadeaux déjà activés gardent leur accès (nombre noté sur le
  // paiement). Le message ne doit pas promettre un retrait qui n'a pas lieu.
  if (origine === 'inscription' && (await estPaiementCadeau(paiementId))) {
    return {
      success: true,
      message:
        data === 'ok'
          ? 'Paiement marqué remboursé. Les liens non activés sont annulés ; les cadeaux déjà activés gardent leur accès (le nombre est noté sur le paiement).'
          : 'Paiement marqué remboursé. Si le cadeau n’était pas encore payé, il est annulé et ses places sont rendues ; sinon il n’a pas été modifié.',
    }
  }
  return {
    success: true,
    message:
      data === 'ok'
        ? 'Paiement marqué remboursé. L’accès correspondant est retiré.'
        : // WHY: double paiement ou paiement qui n'avait pas ouvert l'accès —
          // le dossier reste couvert par un autre paiement, on n'y touche pas.
          'Paiement marqué remboursé. Le dossier n’a pas été modifié : ce paiement n’était pas celui qui ouvrait l’accès.',
  }
}
