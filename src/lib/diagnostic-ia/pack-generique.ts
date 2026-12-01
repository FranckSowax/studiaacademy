import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import type { FamilleId, PisteId } from './referentiels'

type Modele = { id: string; label: string; kw: string[]; pistes: PisteId[] }

const UNIVERSELLES: Modele[] = [
  { id: 'emails', label: 'Lire et rédiger des e-mails', kw: ['mail', 'e-mail', 'courriel', 'relance', 'message'], pistes: ['redaction'] },
  { id: 'reunions', label: 'Réunions et comptes rendus', kw: ['reunion', 'compte rendu', 'cr', 'point', 'comite'], pistes: ['redaction', 'diffusion'] },
  { id: 'presentations', label: 'Préparer des présentations', kw: ['presentation', 'diapositive', 'slide', 'revue'], pistes: ['redaction'] },
]

const PAR_FAMILLE: Record<FamilleId, Modele[]> = {
  production: [
    { id: 'prod_rapport_poste', label: 'Rapport de fin de poste', kw: ['poste', 'passation', 'releve', 'quart'], pistes: ['redaction'] },
    { id: 'prod_arrets', label: 'Saisie et suivi des arrêts', kw: ['arret', 'panne', 'rendement', 'incident'], pistes: ['collecte', 'analyse'] },
    { id: 'prod_planning', label: "Planning et affectation de l'équipe", kw: ['planning', 'affectation', 'roulement', 'absence'], pistes: ['alertes'] },
    { id: 'prod_indicateurs', label: 'Rapports et indicateurs mensuels', kw: ['mensuel', 'indicateur', 'bilan', 'tableau de bord'], pistes: ['analyse'] },
    { id: 'prod_consignes', label: "Consignes et briefings d'équipe", kw: ['consigne', 'briefing', 'securite', 'affichage'], pistes: ['diffusion'] },
  ],
  maintenance: [
    { id: 'maint_interventions', label: "Comptes rendus d'intervention", kw: ['intervention', 'depannage', 'bon de travail', 'ot'], pistes: ['redaction'] },
    { id: 'maint_preventif', label: 'Maintenance préventive', kw: ['preventif', 'inspection', 'gamme', 'graissage'], pistes: ['alertes'] },
    { id: 'maint_pannes', label: "Analyse de l'historique des pannes", kw: ['historique', 'panne', 'fiabilite', 'recurrent'], pistes: ['analyse'] },
    { id: 'maint_pieces', label: 'Stock de pièces détachées et commandes', kw: ['piece', 'magasin', 'rechange', 'commande'], pistes: ['collecte', 'alertes'] },
    { id: 'maint_documentation', label: 'Chercher dans la documentation technique', kw: ['documentation', 'manuel', 'notice', 'schema'], pistes: ['recherche'] },
  ],
  qualite: [
    { id: 'qual_non_conformites', label: 'Non-conformités et suivi qualité', kw: ['non-conformite', 'reclamation', 'controle', 'qualite'], pistes: ['collecte', 'redaction'] },
    { id: 'qual_audits', label: 'Préparer et suivre les audits', kw: ['audit', 'inspection', 'constat', 'ecart'], pistes: ['redaction', 'alertes'] },
    { id: 'qual_procedures', label: 'Rédiger ou mettre à jour des procédures', kw: ['procedure', 'mode operatoire', 'instruction', 'standard'], pistes: ['redaction'] },
    { id: 'qual_actions', label: "Suivi des plans d'actions", kw: ['action', 'corrective', 'plan', 'suivi'], pistes: ['alertes'] },
    { id: 'qual_incidents', label: 'Déclarations et suivi des incidents', kw: ['incident', 'accident', 'presqu accident', 'securite'], pistes: ['collecte'] },
  ],
  logistique: [
    { id: 'log_stocks', label: 'Suivi des stocks et inventaires', kw: ['stock', 'inventaire', 'rupture', 'magasin'], pistes: ['collecte', 'alertes'] },
    { id: 'log_commandes', label: 'Demandes d’achat et bons de commande', kw: ['commande', 'achat', 'bon', 'demande'], pistes: ['redaction'] },
    { id: 'log_fournisseurs', label: 'Comparer les offres des fournisseurs', kw: ['fournisseur', 'devis', 'offre', 'comparatif'], pistes: ['analyse'] },
    { id: 'log_livraisons', label: 'Suivi des livraisons et des retards', kw: ['livraison', 'retard', 'transport', 'expedition'], pistes: ['alertes'] },
    { id: 'log_douane', label: 'Dossiers d’importation et de transit', kw: ['import', 'transit', 'douane', 'dossier'], pistes: ['collecte'] },
  ],
  finance: [
    { id: 'fin_saisie', label: 'Saisie et pointage des pièces comptables', kw: ['saisie', 'facture', 'pointage', 'piece'], pistes: ['collecte'] },
    { id: 'fin_rapprochement', label: 'Rapprochements bancaires', kw: ['rapprochement', 'banque', 'releve', 'ecart'], pistes: ['analyse'] },
    { id: 'fin_relances', label: 'Relances des impayés', kw: ['relance', 'impaye', 'creance', 'recouvrement'], pistes: ['alertes', 'redaction'] },
    { id: 'fin_reporting', label: 'Rapports financiers mensuels', kw: ['mensuel', 'reporting', 'cloture', 'budget'], pistes: ['analyse'] },
    { id: 'fin_notes_frais', label: 'Notes de frais et justificatifs', kw: ['frais', 'justificatif', 'remboursement', 'mission'], pistes: ['collecte'] },
  ],
  rh: [
    { id: 'rh_recrutement', label: 'Offres d’emploi et tri des candidatures', kw: ['recrutement', 'candidature', 'cv', 'offre'], pistes: ['redaction', 'analyse'] },
    { id: 'rh_dossiers', label: 'Dossiers du personnel et attestations', kw: ['dossier', 'attestation', 'contrat', 'personnel'], pistes: ['redaction'] },
    { id: 'rh_conges', label: 'Suivi des congés et des absences', kw: ['conge', 'absence', 'planning', 'permission'], pistes: ['alertes'] },
    { id: 'rh_paie', label: 'Préparation des éléments de paie', kw: ['paie', 'variable', 'heures', 'prime'], pistes: ['collecte'] },
    { id: 'rh_formation', label: 'Plan et suivi des formations', kw: ['formation', 'plan', 'inscription', 'besoin'], pistes: ['collecte', 'alertes'] },
  ],
  commercial: [
    { id: 'com_devis', label: 'Devis et propositions commerciales', kw: ['devis', 'proposition', 'offre', 'prix'], pistes: ['redaction'] },
    { id: 'com_relances', label: 'Relances des clients et des prospects', kw: ['relance', 'prospect', 'client', 'rappel'], pistes: ['alertes', 'redaction'] },
    { id: 'com_reclamations', label: 'Réponses aux réclamations', kw: ['reclamation', 'plainte', 'litige', 'reponse'], pistes: ['redaction'] },
    { id: 'com_fichier', label: 'Mise à jour du fichier clients', kw: ['fichier', 'client', 'contact', 'base'], pistes: ['collecte'] },
    { id: 'com_ventes', label: 'Suivi des ventes et des objectifs', kw: ['vente', 'objectif', 'chiffre', 'resultat'], pistes: ['analyse'] },
  ],
  direction: [
    { id: 'dir_tableaux', label: 'Tableaux de bord et points de pilotage', kw: ['tableau de bord', 'pilotage', 'indicateur', 'synthese'], pistes: ['analyse'] },
    { id: 'dir_notes', label: 'Notes et synthèses pour la hiérarchie', kw: ['note', 'synthese', 'rapport', 'direction'], pistes: ['redaction'] },
    { id: 'dir_actions', label: 'Suivi des décisions et des actions', kw: ['decision', 'action', 'suivi', 'echeance'], pistes: ['alertes'] },
    { id: 'dir_courriers', label: 'Courriers officiels et réponses', kw: ['courrier', 'lettre', 'reponse', 'officiel'], pistes: ['redaction'] },
    { id: 'dir_veille', label: 'Lire et résumer des documents longs', kw: ['document', 'resume', 'lecture', 'veille'], pistes: ['recherche'] },
  ],
  informatique: [
    { id: 'info_tickets', label: 'Traiter les demandes d’assistance', kw: ['ticket', 'assistance', 'support', 'demande'], pistes: ['redaction', 'recherche'] },
    { id: 'info_comptes', label: 'Créer et suivre les comptes utilisateurs', kw: ['compte', 'acces', 'utilisateur', 'mot de passe'], pistes: ['collecte'] },
    { id: 'info_parc', label: 'Inventaire du matériel et des licences', kw: ['inventaire', 'materiel', 'licence', 'parc'], pistes: ['collecte', 'alertes'] },
    { id: 'info_documentation', label: 'Rédiger des guides et des procédures', kw: ['guide', 'procedure', 'documentation', 'tutoriel'], pistes: ['redaction'] },
    { id: 'info_incidents', label: 'Suivi des incidents et des pannes', kw: ['incident', 'panne', 'coupure', 'reseau'], pistes: ['alertes', 'analyse'] },
  ],
  administration: [
    { id: 'adm_courriers', label: 'Courriers et enregistrement du courrier', kw: ['courrier', 'enregistrement', 'arrivee', 'depart'], pistes: ['redaction', 'collecte'] },
    { id: 'adm_classement', label: 'Classement et recherche de documents', kw: ['classement', 'archive', 'document', 'dossier'], pistes: ['recherche'] },
    { id: 'adm_agenda', label: 'Agendas, rendez-vous et déplacements', kw: ['agenda', 'rendez-vous', 'deplacement', 'mission'], pistes: ['alertes'] },
    { id: 'adm_fournitures', label: 'Commandes de fournitures', kw: ['fourniture', 'commande', 'bureau', 'stock'], pistes: ['collecte'] },
    { id: 'adm_formulaires', label: 'Remplir des formulaires et des dossiers', kw: ['formulaire', 'dossier', 'declaration', 'administratif'], pistes: ['collecte'] },
  ],
}

/**
 * Catalogue de secours, sans modèle : 3 tâches universelles et 5 par famille présente.
 *
 * @example
 * const catalogue = packGenerique(fiche.departements)
 */
export function packGenerique(departements: Fiche['departements']): Catalogue {
  const familles = [...new Set(departements.map((d) => d.famille))]
  return {
    accroche: 'Chaque semaine, des heures partent dans des tâches qui se répètent. Repérons ensemble les vôtres.',
    exemples_fonction: ['Assistant de direction', 'Chef de service', 'Technicien'],
    interets_libelles: {},
    taches: [
      ...UNIVERSELLES.map((m) => ({ ...m, d: ['*'] })),
      ...familles.flatMap((f) =>
        PAR_FAMILLE[f].map((m) => ({ ...m, d: departements.filter((d) => d.famille === f).map((d) => d.id) })),
      ),
    ],
  }
}
