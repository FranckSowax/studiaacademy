import { MODELE_EMAIL_RH } from './email-rh-modele'

/**
 * E-mail aux responsables RH et formation (modèle « rh_bases_ia ») : textes selon la fonction et le
 * secteur, puis composition du texte et du HTML. Pur et sans dépendance serveur : l'admin s'en sert
 * pour l'aperçu, le service pour l'envoi.
 */

export const MODELE_RH = 'rh_bases_ia'

/** Affiché à la place d'un lien tant que l'e-mail n'est pas parti : les liens sont créés à l'envoi. */
export const LIEN_A_VENIR = '[lien créé à l’envoi]'

/** Ce que l'on enregistre avec le message ; les liens n'y figurent pas. */
export interface VariablesRh {
  entreprise: string
  contact_nom: string
  accroche: string
  exemples_ia: string
  origine_contact: string
}

export interface VariablesEmailRh extends VariablesRh {
  /** Objet corrigé par l'équipe ; à défaut, l'objet du modèle. */
  sujet?: string
  lien_diagnostic: string
  lien_essai: string
  lien_desinscription: string
}

const TEXTE = `Bonjour {{contact_nom}},

{{accroche}}

Avant de choisir un outil d’IA, une question compte davantage : que doivent savoir faire vos équipes, et dans quel ordre ? Voici comment nous procédons.

D’ABORD LES GESTES DE BASE
Copier, coller, passer d’une fenêtre à l’autre, corriger un texte sans lâcher le clavier. Ces gestes reviennent toute la journée. Une personne à l’aise sur son poste apprend ensuite l’IA plus sereinement.

ENSUITE L’IA, SUR DE VRAIES TÂCHES
Par exemple {{exemples_ia}}. Chacun apprend à formuler une demande claire, à vérifier la réponse et à protéger les données de l’entreprise.

Pour juger par vous-même, nous vous ouvrons deux accès, sans frais ni engagement.

1. Un diagnostic IA préparé pour {{entreprise}}
8 minutes par personne, sur téléphone, sans créer de compte. À la clôture, vous recevez une synthèse par service. Les réponses individuelles restent confidentielles.
{{lien_diagnostic}}

2. 48 h d’essai de Clavier Express
Notre formation aux raccourcis clavier, à ouvrir sur un ordinateur. Les 48 h ne commencent qu’à votre première connexion.
{{lien_essai}}

Souhaitez-vous en parler 15 minutes ? Répondez à cet e-mail avec le jour qui vous convient, ou écrivez-nous sur WhatsApp au +241 77 67 01 58.

Bien cordialement,
Jade, assistante IA de Studia Academy
Un membre de l’équipe, à Libreville, lit vos réponses.

--
Studia Academy, formations IA et numérique, Libreville (Gabon)
https://www.studia.academy
{{origine_contact}}
Ne plus recevoir nos messages : {{lien_desinscription}}`

const uneLigne = (v: string) => v.replace(/\s+/g, ' ').trim()

/** Objet de l'e-mail pour une entreprise. */
export const sujetRh = (entreprise: string) => `${uneLigne(entreprise)} : par où commencer avec l’IA ?`

const ENTITES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const echapper = (v: string) => v.replace(/[&<>"']/g, (c) => ENTITES[c])

/** Remplace les repères en une seule passe : une valeur n'est jamais relue comme un modèle. */
function remplir(modele: string, valeurs: Record<string, string>, transformer: (v: string) => string): string {
  const rendu = modele.replace(/\{\{(\w+)\}\}/g, (_, cle: string) => {
    const v = Object.hasOwn(valeurs, cle) ? valeurs[cle] : undefined
    if (typeof v !== 'string' || !v.trim()) throw new Error(`E-mail RH : variable manquante (${cle}).`)
    return transformer(v.trim())
  })
  if (rendu.includes('{{')) throw new Error('E-mail RH : un repère n’a pas été remplacé.')
  return rendu
}

/**
 * Compose l'e-mail. Lève une erreur si une variable manque ou si un repère reste dans le résultat.
 *
 * @example
 * const { sujet, texte, html } = composerEmailRh({ ...variables, lien_diagnostic, lien_essai, lien_desinscription })
 */
export function composerEmailRh(variables: VariablesEmailRh): { sujet: string; texte: string; html: string } {
  const sujet = uneLigne(variables.sujet ?? '') || sujetRh(variables.entreprise)
  const valeurs = { ...variables, sujet }
  return { sujet: remplir('{{sujet}}', valeurs, uneLigne), texte: remplir(TEXTE, valeurs, (v) => v), html: remplir(MODELE_EMAIL_RH, valeurs, echapper) }
}

/** L'e-mail tel qu'il partira, sans aucun lien réel : boutons inertes, texte « lien créé à l'envoi ». */
export function apercuEmailRh(variables: VariablesRh, sujet?: string): { sujet: string; texte: string; html: string } {
  const e = composerEmailRh({ ...variables, sujet, lien_diagnostic: LIEN_A_VENIR, lien_essai: LIEN_A_VENIR, lien_desinscription: LIEN_A_VENIR })
  return { ...e, html: e.html.split(`href="${LIEN_A_VENIR}"`).join(`title="${LIEN_A_VENIR}"`) }
}

/** Variables relues depuis la base (JSON libre) ; null si elles sont incomplètes. */
export function lireVariablesRh(v: unknown): VariablesRh | null {
  if (typeof v !== 'object' || v === null) return null
  const o = v as Record<string, unknown>
  const cles = ['entreprise', 'contact_nom', 'accroche', 'exemples_ia', 'origine_contact'] as const
  if (cles.some((c) => typeof o[c] !== 'string' || !(o[c] as string).trim())) return null
  return Object.fromEntries(cles.map((c) => [c, o[c]])) as unknown as VariablesRh
}

// ---------- Textes selon le contact ----------

const SUITE_ACCROCHE =
  'Nous aidons les équipes à travailler plus vite sur ordinateur, puis à se servir de l’intelligence artificielle dans leurs tâches de tous les jours.'

const simplifier = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const RH = /\b(rh|drh|ressources humaines|capital humain)\b/
const METIERS_RH = /\b(carrieres?|talents?|recrutement|paie|personnel|competences?)\b/

/** « de » ou « d’ » devant un nom d'entreprise. */
const de = (nom: string) => (/^[aeiouy]/.test(simplifier(nom)) ? `d’${nom}` : `de ${nom}`)

/**
 * Première phrase de l'e-mail, tirée de l'intitulé du poste et de rien d'autre. Null si l'intitulé ne
 * parle ni de formation ni de ressources humaines : mieux vaut ne pas écrire que se tromper de métier.
 * WHY: « vous dirigez » demande un titre de direction ET les ressources humaines dans l'intitulé ; un
 * chef de service carrières ou un adjoint « travaille aux ressources humaines ».
 *
 * @example
 * accrocheRh('Directrice RH', 'Exemple SA') // 'Vous dirigez les ressources humaines d’Exemple SA. Nous aidons…'
 */
export function accrocheRh(fonction: string | null, entreprise: string): string | null {
  const f = simplifier(fonction ?? '')
  const nom = uneLigne(entreprise)
  if (/\bformations?\b/.test(f) && !RH.test(f)) return `Vous pilotez la formation chez ${nom}. ${SUITE_ACCROCHE}`
  if (!RH.test(f) && !METIERS_RH.test(f)) return null
  const dirige = /^(directeur|directrice|chef|cheffe|drh)\b/.test(f) && RH.test(f) && !/\badjointe?\b/.test(f)
  return `${dirige ? 'Vous dirigez les ressources humaines' : 'Vous travaillez aux ressources humaines'} ${de(nom)}. ${SUITE_ACCROCHE}`
}

const COMPTE_RENDU_NOTICE = 'rédiger un compte rendu de réunion, résumer une notice technique ou mettre à jour une consigne'
const EXEMPLES: Record<string, string> = {
  'banque-assurance': 'résumer une procédure, préparer une réponse à un client ou rédiger un compte rendu de réunion',
  sante: 'résumer une documentation produit, préparer une réponse à un client ou rédiger une procédure',
  industrie: COMPTE_RENDU_NOTICE,
  'energie-mines': COMPTE_RENDU_NOTICE,
  'transport-logistique': 'préparer une réponse à un client, résumer un dossier ou rédiger un compte rendu d’incident',
  administration: 'rédiger un courrier, résumer un dossier ou préparer une note de synthèse',
}

/** Exemples de tâches selon le secteur du diagnostic ; un secteur sans texte propre reçoit le texte général. */
export const exemplesIa = (secteur: string) =>
  EXEMPLES[secteur] ?? 'rédiger un compte rendu de réunion, résumer un document ou préparer une réponse à un client'

export interface SourceAdresse {
  email_origine: string | null
  /** Page où l'adresse est publiée. */
  email_source_url?: string | null
  source_url: string
}

/** Domaine de la page qui publie l'adresse ; null si on ne la connaît pas (un profil LinkedIn ne la publie pas). */
function domainePublication(c: SourceAdresse): string | null {
  for (const u of [c.email_source_url, c.source_url]) {
    try {
      const hote = new URL(u ?? '').hostname.replace(/^www\./, '')
      if (!/(^|\.)linkedin\.com$/.test(hote)) return hote
    } catch {
      // adresse absente ou illisible : essayer la suivante
    }
  }
  return null
}

/**
 * Phrase, toujours exacte, qui dit au destinataire d'où vient son adresse. Null si l'origine est
 * inconnue : le message ne se prépare pas.
 *
 * @example
 * origineContact({ email_origine: 'publie', source_url: 'https://exemple.test/equipe' })
 */
export function origineContact(c: SourceAdresse): string | null {
  if (c.email_origine === 'service') {
    return 'Vous recevez ce message à titre professionnel : votre fonction figure sur votre profil LinkedIn et votre adresse a été trouvée par un service de recherche de contacts.'
  }
  const domaine = domainePublication(c)
  return domaine ? `Vous recevez ce message à titre professionnel : vos coordonnées sont publiées sur ${domaine}.` : null
}
