import { SECTEURS } from '@/lib/secteurs'

/**
 * Secteurs proposés dans la demande de diagnostic IA.
 * WHY: `SECTEURS` décrit les formations par métier et ne couvre pas l'industrie, le BTP ou
 * l'énergie ; le diagnostic s'adresse à toute entreprise, d'où cette liste élargie.
 */
export const SECTEURS_DIAGNOSTIC: { slug: string; label: string }[] = [
  ...SECTEURS.map((s) => ({ slug: s.slug, label: s.label })),
  { slug: 'industrie', label: 'Industrie et production' },
  { slug: 'btp', label: 'Bâtiment et travaux publics' },
  { slug: 'energie-mines', label: 'Énergie, pétrole et mines' },
  { slug: 'transport-logistique', label: 'Transport et logistique' },
  { slug: 'banque-assurance', label: 'Banque et assurance' },
  { slug: 'hotellerie-restauration', label: 'Hôtellerie et restauration' },
  { slug: 'telecoms-numerique', label: 'Télécoms et numérique' },
  { slug: 'autre', label: 'Autre secteur' },
]

export const SLUGS_SECTEURS_DIAGNOSTIC = SECTEURS_DIAGNOSTIC.map((s) => s.slug)

/**
 * Libellé d'un secteur du diagnostic ; le slug lui-même s'il est inconnu.
 *
 * @example
 * libelleSecteur('btp') // 'Bâtiment et travaux publics'
 */
export function libelleSecteur(slug: string): string {
  return SECTEURS_DIAGNOSTIC.find((s) => s.slug === slug)?.label ?? slug
}
