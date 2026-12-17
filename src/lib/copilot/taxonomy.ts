// ============================================
// Copilote — taxonomie des intentions (pur, partagé serveur / interface)
// ============================================
// Source : docs/copilote/profil-activite.md §2.1. Toute modification de cette
// liste incrémente COPILOT_SCHEMA_VERSION : les analyses plus anciennes sont
// refaites à l'ouverture du panneau, jamais en masse.

/** Version du format d'analyse du copilote. */
export const COPILOT_SCHEMA_VERSION = 1

export interface IntentDefinition {
  label: string
  /** Définition d'une phrase, reprise telle quelle dans la consigne du modèle. */
  definition: string
  /** Cas voisin qui n'en relève PAS, pour aider le modèle à trancher. */
  counterExample: string
  /** L'intention porte sur une offre du catalogue (recommandations, panier). */
  catalog: boolean
  /** Un humain désigné doit reprendre : aucune suggestion commerciale. */
  handover: boolean
}

export const INTENTS = {
  explore_offer: {
    label: 'Cherche une formation',
    definition: 'Veut se former mais ne sait pas encore quelle offre choisir.',
    counterExample: 'Demande le prix d’une formation qu’il nomme → specific_offer.',
    catalog: true,
    handover: false,
  },
  specific_offer: {
    label: 'Offre précise',
    definition: 'Demande le prix, la date, le lieu ou le contenu d’une offre qu’il nomme ou qu’on lui a envoyée.',
    counterExample: '« Je veux me former à l’IA » sans offre précise → explore_offer.',
    catalog: true,
    handover: false,
  },
  payment: {
    label: 'Paiement',
    definition: 'Est inscrit ou sur le point de payer : moyen de paiement, confirmation, reçu.',
    counterExample: '« C’est combien ? » → specific_offer.',
    catalog: false,
    handover: false,
  },
  company: {
    label: 'Entreprise',
    definition: 'Veut former une équipe ou une structure, ou demande un devis pour plusieurs personnes.',
    counterExample: 'Un salarié qui paie lui-même sa formation → explore_offer ou specific_offer.',
    catalog: false,
    handover: false,
  },
  off_catalog: {
    label: 'Hors catalogue',
    definition: 'Cherche un thème, un format ou un lieu que le catalogue ne propose pas.',
    counterExample: 'L’offre existe mais la date ne lui convient pas → objection, pas hors catalogue.',
    catalog: false,
    handover: false,
  },
  learner_support: {
    label: 'Déjà client',
    definition: 'Est déjà inscrit ou formé : accès, replay, attestation, problème technique.',
    counterExample: 'Question posée avant tout achat → specific_offer.',
    catalog: false,
    handover: false,
  },
  complaint: {
    label: 'Réclamation',
    definition: 'Exprime un mécontentement, demande un remboursement ou signale un litige.',
    counterExample: 'Trouve simplement le prix élevé → objection de prix, pas réclamation.',
    catalog: false,
    handover: true,
  },
  partnership: {
    label: 'Partenariat',
    definition: 'Propose de collaborer : formateur, partenaire, prestataire, candidature, presse.',
    counterExample: 'Une entreprise qui veut former ses salariés → company.',
    catalog: false,
    handover: false,
  },
  first_contact: {
    label: 'Prise de contact',
    definition: 'A salué ou écrit sans rien demander encore.',
    counterExample: 'Un bonjour suivi d’une question → l’intention de la question.',
    catalog: false,
    handover: false,
  },
  uncertain: {
    label: 'Incertaine',
    definition: 'Rien dans la conversation ne permet de trancher entre les autres intentions.',
    counterExample: 'Un indice faible mais réel → l’intention la plus probable, confiance faible.',
    catalog: false,
    handover: false,
  },
} as const satisfies Record<string, IntentDefinition>

export type CopilotIntent = keyof typeof INTENTS

export const INTENT_KEYS = Object.keys(INTENTS) as CopilotIntent[]

export const CONFIDENCES = { high: 'Élevée', medium: 'Moyenne', low: 'Faible' } as const
export type Confidence = keyof typeof CONFIDENCES

/** Vrai si la valeur est une intention connue. */
export function isIntent(value: unknown): value is CopilotIntent {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(INTENTS, value)
}

/**
 * Ramène une valeur quelconque à la taxonomie : inconnue → « incertaine ».
 *
 * @example
 * toIntent('achat') // 'uncertain'
 */
export function toIntent(value: unknown): CopilotIntent {
  return isIntent(value) ? value : 'uncertain'
}

/**
 * Intention v1 (qualification existante, src/lib/inbox/analysis.ts) → intention
 * du copilote, pour afficher quelque chose avant la première analyse v2.
 * Approximation assumée : la v1 ne distingue pas entreprise et partenariat.
 *
 * @example
 * fromLegacyIntent('pricing') // 'specific_offer'
 */
export function fromLegacyIntent(legacy: unknown): CopilotIntent {
  switch (legacy) {
    case 'information':
      return 'explore_offer'
    case 'pricing':
    case 'schedule':
    case 'enrollment':
      return 'specific_offer'
    case 'payment':
      return 'payment'
    case 'support':
      return 'learner_support'
    case 'complaint':
      return 'complaint'
    case 'partnership':
      return 'company'
    default:
      return 'uncertain'
  }
}

/** Texte de la consigne du modèle : une ligne par intention, définition et contre-exemple. */
export function intentsPromptBlock(): string {
  return INTENT_KEYS.map((k) => `- ${k} : ${INTENTS[k].definition} Contre-exemple : ${INTENTS[k].counterExample}`).join('\n')
}
