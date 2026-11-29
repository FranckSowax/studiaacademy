// ============================================
// Accès à une formation en ligne — règles pures (sans E/S)
// ============================================
// Qui a accès, qui peut être inscrit à la main par un admin, quel accès peut
// être retiré. `revoked` : accès retiré par un admin (remboursement, erreur) ;
// la progression est conservée, la place est libérée.

export type MotifInscription = 'offert' | 'hors_ligne'
export type ModeHorsLigne = 'cash' | 'airtel_money'

const MOTIFS: Record<MotifInscription, string> = {
  offert: 'Accès offert',
  hors_ligne: 'Payé hors ligne',
}

export function motifInscription(motif: MotifInscription): string {
  return MOTIFS[motif]
}

/**
 * L'élève peut-il suivre la formation ?
 *
 * @example
 * aAcces('revoked') // false
 */
export function aAcces(status: string | null | undefined): boolean {
  return status === 'active' || status === 'completed'
}

/** Un admin peut ouvrir l'accès tant qu'il n'est pas déjà ouvert. */
export function peutInscrire(status: string | null | undefined): boolean {
  return !aAcces(status)
}

/** Un admin ne retire qu'un accès ouvert. */
export function peutRetirer(status: string | null | undefined): boolean {
  return aAcces(status)
}

export interface SaisieInscriptionManuelle {
  motif: MotifInscription
  montant?: number
  mode?: ModeHorsLigne
}

/**
 * Contrôle la saisie d'une inscription manuelle et retourne les colonnes de
 * paiement à enregistrer.
 * WHY: un accès offert est enregistré à 0 FCFA sans mode, pour qu'il ne gonfle
 * pas le chiffre d'affaires du tableau de bord.
 *
 * @example
 * validerInscriptionManuelle({ motif: 'offert' }) // { ok: true, paiement: { payment_method: null, payment_amount_fcfa: 0 } }
 */
export function validerInscriptionManuelle(
  saisie: SaisieInscriptionManuelle,
):
  | { ok: true; paiement: { payment_method: ModeHorsLigne | null; payment_amount_fcfa: number } }
  | { ok: false; error: string } {
  if (saisie.motif === 'offert') return { ok: true, paiement: { payment_method: null, payment_amount_fcfa: 0 } }
  if (!Number.isInteger(saisie.montant) || (saisie.montant ?? 0) <= 0) {
    return { ok: false, error: 'Indiquez le montant encaissé, en FCFA entiers.' }
  }
  if (saisie.mode !== 'cash' && saisie.mode !== 'airtel_money') {
    return { ok: false, error: 'Indiquez comment le paiement a été reçu.' }
  }
  return { ok: true, paiement: { payment_method: saisie.mode, payment_amount_fcfa: saisie.montant as number } }
}
