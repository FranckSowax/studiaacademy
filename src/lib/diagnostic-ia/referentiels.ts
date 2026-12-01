/**
 * Référentiels fixes du diagnostic IA. Identiques pour toutes les entreprises.
 * WHY: les identifiants servent aux statistiques et aux propositions de formation ;
 * les changer impose d'augmenter REFERENTIELS_VERSION.
 */
export const REFERENTIELS_VERSION = 1

export const FREQUENCES = [
  { id: 'plusieurs', label: 'Plusieurs fois par jour', parAn: 690, points: 34 },
  { id: 'jour', label: 'Chaque jour ou chaque poste', parAn: 230, points: 30 },
  { id: 'semaine', label: 'Chaque semaine', parAn: 46, points: 22 },
  { id: 'mois', label: 'Chaque mois', parAn: 11, points: 12 },
] as const

export const DUREES = [
  { id: 'd10', label: 'Moins de 15 min', minutes: 10, points: 4 },
  { id: 'd22', label: '15 à 30 min', minutes: 22, points: 8 },
  { id: 'd45', label: '30 min à 1 h', minutes: 45, points: 12 },
  { id: 'd90', label: '1 à 2 h', minutes: 90, points: 14 },
  { id: 'd150', label: 'Plus de 2 h', minutes: 150, points: 16 },
] as const

export const SOURCES = [
  { id: 'papier', label: 'Notes papier', nature: 'papier' },
  { id: 'oral', label: "À l'oral ou de mémoire", nature: 'papier' },
  { id: 'excel', label: 'Un fichier tableur', nature: 'numerique' },
  { id: 'mails', label: 'Des e-mails ou messages', nature: 'numerique' },
  { id: 'logiciel', label: 'Un logiciel métier', nature: 'numerique' },
  { id: 'collegues', label: 'Plusieurs collègues', nature: 'autre' },
  { id: 'terrain', label: 'Relevés sur le terrain', nature: 'autre' },
] as const

export const DIFFICULTES = [
  { id: 'rassembler', label: 'Rassembler les informations', points: 9 },
  { id: 'ressaisir', label: 'Recopier ou ressaisir', points: 12 },
  { id: 'calculer', label: 'Faire les calculs', points: 9 },
  { id: 'rediger', label: 'Rédiger ou mettre en forme', points: 9 },
  { id: 'verifier', label: 'Vérifier, corriger', points: 4 },
  { id: 'diffuser', label: 'Diffuser, relancer', points: 6 },
  { id: 'retrouver', label: 'Retrouver une information', points: 7 },
] as const
export const PLAFOND_DIFFICULTES = 26

export const FORMES = [
  { id: 'toujours', label: 'Toujours la même', points: 14 },
  { id: 'souvent', label: 'Souvent la même', points: 9 },
  { id: 'varie', label: 'Elle varie à chaque fois', points: 2 },
] as const

export const DESTINATAIRES = [
  { id: 'moi', label: 'Moi' },
  { id: 'equipe', label: 'Mon équipe' },
  { id: 'hierarchie', label: 'Ma hiérarchie' },
  { id: 'service', label: 'Un autre service' },
  { id: 'externe', label: 'Un fournisseur ou un externe' },
] as const

export const SOUHAITS = [
  { id: 'premier_jet', label: "Préparer un premier jet que je n'ai plus qu'à relire" },
  { id: 'calculs', label: 'Faire les calculs et me sortir les chiffres clés' },
  { id: 'rassembler', label: 'Rassembler en un seul endroit des infos dispersées' },
  { id: 'alerter', label: 'Me prévenir quand quelque chose dérape ou arrive à échéance' },
  { id: 'diffuser', label: 'Transmettre la bonne info aux bonnes personnes' },
  { id: 'retrouver', label: 'Retrouver une information en quelques secondes' },
] as const

export const INTERETS = [
  { id: 'chiffres', label: 'Mieux exploiter les chiffres' },
  { id: 'redaction', label: 'Rédiger plus vite et mieux' },
  { id: 'organisation', label: "Organiser et suivre le travail de l'équipe" },
  { id: 'reunions', label: 'Des réunions plus courtes et mieux suivies' },
  { id: 'automatiser', label: 'Faire disparaître les ressaisies' },
  { id: 'referent', label: 'Devenir le relais de mon service' },
] as const

export const FORMATS = [
  'Séances courtes de 2 h',
  'Demi-journée',
  'Journée complète',
  'Accompagnement individuel',
  'Tutoriels à suivre seul',
] as const

export const FREINS = [
  'Je ne sais pas par où commencer',
  'Peur de faire des erreurs',
  'Confidentialité des données',
  'Manque de temps',
  'Équipement ou connexion',
  "Je n'en vois pas encore l'intérêt",
] as const

export const NIVEAUX_IA = [
  { id: 0, label: 'Jamais essayé' },
  { id: 1, label: 'Testé une ou deux fois' },
  { id: 2, label: 'De temps en temps' },
  { id: 3, label: 'Régulièrement' },
] as const

export const FAMILLES = [
  { id: 'production', label: 'Production' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'qualite', label: 'Qualité, hygiène, sécurité' },
  { id: 'logistique', label: 'Logistique et achats' },
  { id: 'finance', label: 'Finance et comptabilité' },
  { id: 'rh', label: 'Ressources humaines' },
  { id: 'commercial', label: 'Commercial et relation client' },
  { id: 'direction', label: 'Direction et management' },
  { id: 'informatique', label: 'Informatique' },
  { id: 'administration', label: 'Administration' },
] as const

export const SUITES = [
  { id: 'm365', label: 'Microsoft 365' },
  { id: 'google', label: 'Google Workspace' },
  { id: 'autre', label: 'Autre' },
  { id: 'inconnu', label: 'Je ne sais pas' },
] as const

export const LICENCES_IA = [
  { id: 'aucune', label: 'Aucune' },
  { id: 'copilot_chat', label: 'Copilot Chat (inclus)' },
  { id: 'copilot_payant', label: 'Copilot (licence payante)' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'inconnu', label: 'Je ne sais pas' },
] as const

export const PISTES = ['collecte', 'redaction', 'analyse', 'alertes', 'diffusion', 'recherche'] as const

export type FrequenceId = (typeof FREQUENCES)[number]['id']
export type DureeId = (typeof DUREES)[number]['id']
export type SourceId = (typeof SOURCES)[number]['id']
export type DifficulteId = (typeof DIFFICULTES)[number]['id']
export type FormeId = (typeof FORMES)[number]['id']
export type SouhaitId = (typeof SOUHAITS)[number]['id']
export type FamilleId = (typeof FAMILLES)[number]['id']
export type PisteId = (typeof PISTES)[number]

/** Identifiants d'un référentiel, pour un schéma Zod `z.enum`. */
export const ids = <T extends readonly { id: string }[]>(liste: T) =>
  liste.map((e) => e.id) as [T[number]['id'], ...T[number]['id'][]]
