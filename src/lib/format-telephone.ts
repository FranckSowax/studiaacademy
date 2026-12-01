/**
 * Groupe les chiffres d'un numéro local pour l'affichage : par paires, et
 * par trois en tête quand le nombre de chiffres est impair.
 *
 * WHY: le Gabon est passé aux numéros à 9 chiffres (« 077 67 01 58 ») ;
 * grouper par paires depuis le début donnait « 07 76 70 15 8 ». Les anciens
 * numéros à 8 chiffres (« 07 67 01 58 ») restent groupés par paires.
 *
 * @example
 * grouperNumeroLocal('077670158') // '077 67 01 58'
 * grouperNumeroLocal('07670158') // '07 67 01 58'
 */
export function grouperNumeroLocal(local: string): string {
  const chiffres = local.replace(/\D/g, '')
  const tete = chiffres.length % 2 === 1 ? 3 : 2
  const paires = chiffres.slice(tete).match(/\d{2}/g) ?? []
  return [chiffres.slice(0, tete), ...paires].filter(Boolean).join(' ')
}
