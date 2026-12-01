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

/**
 * Remet le 0 national devant un numéro gabonais pris à l'international, pour
 * l'afficher comme on l'écrit au Gabon.
 *
 * WHY: depuis le passage à 9 chiffres, le 0 tombe à l'international
 * (+241 77 67 01 58) mais s'écrit au Gabon (077 67 01 58). Un ancien numéro
 * à 8 chiffres commence déjà par 0 : il reste tel quel.
 *
 * @example
 * avecZeroNational('77670158') // '077670158'
 * avecZeroNational('07670158') // '07670158'
 */
export function avecZeroNational(local: string): string {
  return local.length === 8 && !local.startsWith('0') ? `0${local}` : local
}
