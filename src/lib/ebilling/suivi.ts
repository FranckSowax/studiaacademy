// ============================================
// Suivi d'un paiement par sa référence — serveur uniquement
// ============================================
// La page de retour et la page qui ouvre le paiement ne connaissent que la
// référence. Elle peut désigner un paiement d'inscription ou un paiement
// Formations IA : on cherche dans les deux dépôts.

import { createAdminClient } from '@/lib/supabase/admin'
import { consumeRateLimit } from '@/lib/security/rate-limit'
import { estUrlHttps, urlRetour } from './client'
import { PAYMENT_RATE_LIMITS, depotFia } from './fia-paiement'
import { journalPortail, trouverLigne, verifierLigne, type Admin, type Depot, type LignePaiement } from './flux'
import { depotInscriptions } from './paiement-cible'
import { REFERENCE_RE, publicStatus, type StatutPublic } from './rules'

const DEPOTS: Depot<LignePaiement>[] = [depotInscriptions as Depot<LignePaiement>, depotFia as Depot<LignePaiement>]

async function trouver(admin: Admin, reference: string) {
  if (!REFERENCE_RE.test(reference)) return null
  for (const depot of DEPOTS) {
    const ligne = await trouverLigne(admin, depot, reference)
    if (ligne) return { depot, ligne }
  }
  return null
}

export interface SuiviPaiement {
  status: StatutPublic
  /** Page du site où poursuivre (fiche de la formation, événements, dossier). */
  retour: string
  /** Vrai si le paiement est celui d'un cadeau : la page de retour ne parle pas d'inscription. */
  cadeau: boolean
}

/**
 * Statut d'un paiement pour la page de retour. Vérifie auprès du portail tant
 * que le paiement n'est pas conclu (au plus une fois toutes les 3 s par
 * référence) ; si le portail ne répond pas, le statut reste « pending ».
 *
 * WHY: le retour du client sur le site ne prouve rien — seul ce contrôle côté
 * serveur, montant compris, ouvre l'accès.
 *
 * @example
 * await suivrePaiement('STUD_1764410000000_A1B2C3D4E5F6') // { status: 'success', retour: '/formations/en-ligne/excel' }
 */
export async function suivrePaiement(reference: string): Promise<SuiviPaiement | null> {
  const admin = createAdminClient()
  const trouve = await trouver(admin, reference)
  if (!trouve) return null
  const { depot, ligne } = trouve

  let status = publicStatus(ligne.statut, ligne.a_regulariser)
  const aVerifier = ligne.statut === 'en_attente' || ligne.statut === 'echec'
  if (aVerifier && (await consumeRateLimit(`paiement:verif:${reference}`, PAYMENT_RATE_LIMITS.verifyPerReference))) {
    try {
      status = await verifierLigne(admin, depot, ligne)
    } catch (error) {
      journalPortail(depot.journal, 'lecture de statut', error)
    }
  }
  // WHY: seule la ligne du registre des inscriptions porte `cible_type` ; le dépôt Formations IA n'en a pas.
  const cadeau = 'cible_type' in ligne && ligne.cible_type === 'cadeau'
  return { status, retour: await depot.retour(admin, ligne), cadeau }
}

export type OuverturePaiement =
  | { etat: 'payable'; billId: string; postUrl: string; callbackUrl: string }
  /** Paiement déjà conclu ou facture absente : on montre la page de vérification. */
  | { etat: 'verification' }

/**
 * Ce qu'il faut pour envoyer le client sur la page de paiement : la facture
 * déjà créée, relue en base. Rouvrir cette page ne crée jamais de nouvelle
 * facture.
 */
export async function ouvrirPaiement(reference: string): Promise<OuverturePaiement | null> {
  const trouve = await trouver(createAdminClient(), reference)
  if (!trouve) return null
  const { ligne } = trouve
  if (ligne.statut !== 'en_attente' || !ligne.bill_id || !ligne.post_url || !estUrlHttps(ligne.post_url)) {
    return { etat: 'verification' }
  }
  return { etat: 'payable', billId: ligne.bill_id, postUrl: ligne.post_url, callbackUrl: urlRetour(reference) }
}
