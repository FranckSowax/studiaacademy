import type { FamilleId } from './referentiels'

/**
 * Départements proposés à une entreprise dont on ne connaît pas l'organigramme, selon son secteur.
 * Provisoires : l'équipe les corrige dans l'admin avant de valider l'e-mail. Aucun effectif n'est supposé.
 */

interface DepartementPropose { label: string; famille: FamilleId; effectif: null }
const d = (label: string, famille: FamilleId): DepartementPropose => ({ label, famille, effectif: null })

const COMMUNS = [
  d('Direction', 'direction'),
  d('Ressources humaines', 'rh'),
  d('Finance et comptabilité', 'finance'),
  d('Administration', 'administration'),
  d('Informatique', 'informatique'),
]
const RELATION_CLIENT = [d('Commercial et relation client', 'commercial')]
const PRODUCTEURS = [d('Logistique et achats', 'logistique'), d('Commercial', 'commercial'), d('Qualité, hygiène, sécurité', 'qualite')]

const PAR_SECTEUR: Record<string, DepartementPropose[]> = {
  'banque-assurance': [...RELATION_CLIENT, d('Qualité et conformité', 'qualite')],
  sante: PRODUCTEURS,
  agriculture: PRODUCTEURS,
  industrie: PRODUCTEURS,
  'transport-logistique': PRODUCTEURS,
  'energie-mines': [
    d('Production', 'production'),
    d('Maintenance', 'maintenance'),
    d('Qualité, hygiène, sécurité', 'qualite'),
    d('Logistique et achats', 'logistique'),
  ],
  administration: [d('Relation avec les usagers', 'commercial')],
}

/**
 * Les cinq départements communs, puis ceux du secteur ; un secteur hors du tableau reçoit la relation client.
 *
 * @example
 * departementsParSecteur('administration').at(-1) // { label: 'Relation avec les usagers', famille: 'commercial', effectif: null }
 */
export const departementsParSecteur = (secteur: string): DepartementPropose[] => [...COMMUNS, ...(PAR_SECTEUR[secteur] ?? RELATION_CLIENT)]
