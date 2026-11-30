// ============================================
// Actions admin sur un paiement — contrôles purs (sans E/S)
// ============================================

const MOTIF_MAX = 300

export const DEJA_TRAITE = 'Ce paiement a déjà été traité. Actualisez la page.'

/** Motif saisi par l'admin : obligatoire, nettoyé ; null s'il est vide. */
export function lireMotif(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null
  const motif = valeur.trim().slice(0, MOTIF_MAX)
  return motif || null
}

/**
 * Message montré à l'admin pour une erreur d'une fonction SQL.
 * WHY: le texte Postgres n'est jamais affiché tel quel.
 */
export function messageErreurSql(message: string | null | undefined): string {
  const texte = message ?? ''
  if (texte.includes('CIBLE_INTROUVABLE')) return 'Le dossier réglé par ce paiement est introuvable.'
  if (texte.includes('RESERVATION_ANNULEE')) {
    return 'Cette réservation a été annulée et sa place libérée : classez le paiement sans suite ou marquez-le remboursé.'
  }
  if (texte.includes('CADEAU_ANNULE')) {
    return 'Ce cadeau a été annulé et ses places rendues : classez le paiement sans suite ou marquez-le remboursé.'
  }
  // Levée par le garde-fou des places quand on rouvre un accès sur une formation complète.
  if (texte.includes('FORMATION_COMPLETE')) {
    return 'Cette formation est complète : libérez une place ou augmentez le nombre de places avant d’ouvrir l’accès.'
  }
  return 'Action impossible pour le moment. Réessayez.'
}
