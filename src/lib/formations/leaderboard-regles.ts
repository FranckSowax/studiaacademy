/**
 * Classement : règles pures. Les autres apprenants n'apparaissent jamais
 * sous leur nom : on ne montre que l'initiale de leur prénom, suivie
 * d'étoiles en nombre fixe (la longueur du prénom ne se devine pas).
 */

export interface LigneClassement {
  user_id: string
  nom: string
  avatar_url: string | null
  rank: number
  is_current: boolean
}

/** « Franck Migan » → « F*** » ; sans nom exploitable → « É*** » (élève). */
export function masquerNom(nom: string | null | undefined): string {
  const initiale = (nom ?? '').trim().match(/\p{L}/u)?.[0]
  return `${(initiale ?? 'É').toLocaleUpperCase('fr')}***`
}

/**
 * Prépare les lignes pour l'affichage : seul l'élève connecté garde son
 * nom, sa photo et son identifiant ; les autres sont masqués, sans photo,
 * et reçoivent un identifiant d'affichage qui ne permet pas de les retrouver.
 */
export function anonymiser<T extends LigneClassement>(lignes: T[]): T[] {
  return lignes.map((l, i) =>
    l.is_current ? l : { ...l, nom: masquerNom(l.nom), avatar_url: null, user_id: `apprenant-${i + 1}` }
  )
}
