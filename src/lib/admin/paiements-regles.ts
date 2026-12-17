// ============================================
// Page admin Paiements — règles pures (sans E/S)
// ============================================
// Forme commune d'une ligne de paiement (les deux registres y sont ramenés),
// statut montré à l'admin, actions permises selon l'état, totaux et filtres.

import type { MobileMoneyMethod, PaymentStatus } from '@/lib/ebilling/rules'

/** Registre d'où vient la ligne : paiements d'inscription ou Formations IA. */
export type OriginePaiement = 'inscription' | 'fia'
export type TypePaiement = 'formation' | 'evenement' | 'fia' | 'cadeau' | 'concours'
export type StatutAffiche = 'en_attente' | 'paye' | 'a_regulariser' | 'echec' | 'rembourse'
export type ActionPaiement = 'reverifier' | 'regulariser' | 'classer' | 'rembourser'

export const TYPE_LABELS: Record<TypePaiement, string> = {
  formation: 'Formation en ligne',
  evenement: 'Événement',
  fia: 'Formation IA',
  cadeau: 'Cadeau',
  concours: 'Prépa concours',
}

export const STATUT_LABELS: Record<StatutAffiche, string> = {
  en_attente: 'En attente',
  paye: 'Payé',
  a_regulariser: 'À régulariser',
  echec: 'Échec',
  rembourse: 'Remboursé',
}

export const METHODE_LABELS: Record<MobileMoneyMethod, string> = {
  airtel_money: 'Airtel Money',
  moov_money: 'Moov Money',
}

export interface LignePaiementAdmin {
  origine: OriginePaiement
  id: string
  type: TypePaiement
  personne: string
  /** E-mail du compte ou du dossier ; null si inconnu. */
  email: string | null
  /** Compte Studia Academy qui a payé, pour ouvrir sa fiche ; null s'il n'y en a pas. */
  userId: string | null
  telephone: string | null
  /** Titre de la formation ou de l'événement réglé. */
  objet: string
  /** Montant facturé, en FCFA. */
  montant: number
  /** Montant confirmé par le portail ; null tant que le paiement n'est pas confirmé. */
  montantPaye: number | null
  methode: MobileMoneyMethod | null
  statut: StatutAffiche
  reference: string
  /** Numéro de transaction de l'opérateur. */
  transaction: string | null
  creeLe: string
  confirmeLe: string | null
  notes: string | null
  /** Réponse brute du portail au moment de la confirmation. */
  reponse: Record<string, unknown> | null
}

/**
 * Statut montré à l'admin : un paiement reçu dont l'accès n'a pas été ouvert
 * est « à régulariser ».
 *
 * @example
 * statutAffiche('paye', true) // 'a_regulariser'
 */
export function statutAffiche(statut: PaymentStatus, aRegulariser: boolean): StatutAffiche {
  return statut === 'paye' && aRegulariser ? 'a_regulariser' : statut
}

/**
 * Actions proposées pour une ligne, dans l'ordre d'affichage.
 * WHY: un paiement remboursé est définitif ; on ne revérifie que ce qui peut
 * encore changer côté portail.
 */
export function actionsPermises(statut: StatutAffiche): ActionPaiement[] {
  if (statut === 'en_attente' || statut === 'echec') return ['reverifier']
  if (statut === 'a_regulariser') return ['regulariser', 'classer', 'rembourser']
  if (statut === 'paye') return ['rembourser']
  return []
}

export interface TotauxPaiements {
  /** Somme encaissée (paiements payés ou à régulariser), en FCFA. */
  encaisse: number
  enAttente: number
  aRegulariser: number
  echecs: number
}

/**
 * Totaux de l'en-tête.
 * WHY: les dossiers à régulariser sont listés quelle que soit leur date ;
 * `depuis` (ISO) garde hors de « encaissé » ceux qui précèdent la période.
 */
export function calculerTotaux(lignes: LignePaiementAdmin[], depuis?: string): TotauxPaiements {
  const totaux: TotauxPaiements = { encaisse: 0, enAttente: 0, aRegulariser: 0, echecs: 0 }
  for (const l of lignes) {
    const dansLaPeriode = !depuis || l.creeLe >= depuis
    if (dansLaPeriode && (l.statut === 'paye' || l.statut === 'a_regulariser')) {
      totaux.encaisse += l.montantPaye ?? l.montant
    }
    if (l.statut === 'en_attente') totaux.enAttente += 1
    if (l.statut === 'a_regulariser') totaux.aRegulariser += 1
    if (l.statut === 'echec') totaux.echecs += 1
  }
  return totaux
}

export interface FiltrePaiements {
  statut: StatutAffiche | 'tous'
  type: TypePaiement | 'tous'
  recherche: string
}

const compact = (texte: string) => texte.toLowerCase().replace(/\s+/g, '')

export function filtrerPaiements(lignes: LignePaiementAdmin[], filtre: FiltrePaiements): LignePaiementAdmin[] {
  const q = compact(filtre.recherche)
  return lignes.filter((l) => {
    if (filtre.statut !== 'tous' && l.statut !== filtre.statut) return false
    if (filtre.type !== 'tous' && l.type !== filtre.type) return false
    if (!q) return true
    return [l.personne, l.email ?? '', l.telephone ?? '', l.reference].some((champ) => compact(champ).includes(q))
  })
}

/** À régulariser d'abord, puis du plus récent au plus ancien. */
export function trierPaiements(lignes: LignePaiementAdmin[]): LignePaiementAdmin[] {
  const rang = (l: LignePaiementAdmin) => (l.statut === 'a_regulariser' ? 0 : 1)
  return [...lignes].sort((a, b) => rang(a) - rang(b) || b.creeLe.localeCompare(a.creeLe))
}
