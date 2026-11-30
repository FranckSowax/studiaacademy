'use server'

import { lireAccesFormateur } from './acces'
import { situationAcces, type SituationAcces } from './acces-regles'

/**
 * Ce que le compte connecté trouve sur /professeur, pour le bandeau du
 * tableau de bord élève. Affichage seulement : chaque page de l'espace
 * revérifie l'accès.
 *
 * @example
 * const situation = await situationEspaceFormateur() // 'formateur' | 'outils_scolaires' | 'refuse'
 */
export async function situationEspaceFormateur(): Promise<SituationAcces> {
  const acces = await lireAccesFormateur()
  return acces ? situationAcces(acces) : 'refuse'
}
