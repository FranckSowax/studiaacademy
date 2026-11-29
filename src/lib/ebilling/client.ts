// ============================================
// Portail de paiement Mobile Money — client HTTP, serveur uniquement
// ============================================
// Aucune clé : le portail crée la facture chez le prestataire, reçoit ses
// notifications et garde le statut de chaque transaction. Trois appels :
// inscription du paiement, création de la facture, lecture du statut.
// Ne jamais importer ce fichier depuis un composant client : un appel parti
// du navigateur permettrait de modifier le montant ou de se déclarer payé.

import { randomBytes } from 'node:crypto'
import {
  MAX_NOM_LENGTH,
  VALIDITE_FACTURE_MINUTES,
  buildReference,
  isAmountPayable,
  readPortalStatus,
  shortDescription,
  toInternationalMsisdn,
  toLocalMsisdn,
  type IssuePortail,
} from './rules'

const TIMEOUT_MS = 20_000
const PORTAIL_PAR_DEFAUT = 'https://futursowax.com/paiement'
const SITE_PAR_DEFAUT = 'https://www.studia.academy'
/** Numéro envoyé quand celui du client n'est pas gabonais : il saisit le sien sur la page de paiement. */
const NUMERO_PAR_DEFAUT = '077000000'
const EMAIL_PAR_DEFAUT = 'paiement@studia.academy'
// WHY: le portail est derrière une protection anti-robot ; sans ces en-têtes
// de navigateur il répond par une page de contrôle au lieu du JSON.
// Chaîne exacte du guide d'intégration : une variante pourtant plus réaliste
// (avec « (KHTML, like Gecko) ») fait couper la connexion par le portail.
// PAIEMENT_PORTAIL_USER_AGENT permet d'en changer sans toucher au code.
const USER_AGENT_PAR_DEFAUT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36'

/**
 * `refus` : le portail a répondu non. `reseau` : timeout, 5xx ou réponse
 * illisible — l'issue réelle est inconnue. `bloque` : page HTML à la place du
 * JSON (adresse du serveur filtrée par la protection anti-robot).
 */
export type PortailErrorKind = 'refus' | 'reseau' | 'bloque'

/** Appel qui a échoué : sert à diagnostiquer dans les journaux. */
export type PortailStep = 'inscription' | 'facture' | 'statut'

export class PortailError extends Error {
  constructor(
    public readonly kind: PortailErrorKind,
    message: string,
    public readonly status?: number,
    public readonly step?: PortailStep,
  ) {
    super(message)
    this.name = 'PortailError'
  }
}

const sansSlashFinal = (url: string) => url.replace(/\/+$/, '')

function portailUrl(): string {
  return sansSlashFinal(process.env.PAIEMENT_PORTAIL_URL?.trim() || PORTAIL_PAR_DEFAUT)
}

function siteUrl(): string {
  return sansSlashFinal(process.env.NEXT_PUBLIC_APP_URL?.trim() || SITE_PAR_DEFAUT)
}

/**
 * Le paiement intégré est-il proposé ? Oui par défaut (aucune clé requise) ;
 * `PAIEMENT_MOBILE_MONEY=off` le retire des formulaires sans toucher au code.
 */
export function isPaiementIntegreDisponible(): boolean {
  return process.env.PAIEMENT_MOBILE_MONEY?.trim().toLowerCase() !== 'off'
}

/** Nouvelle référence, unique et imprévisible. */
export function nouvelleReference(): string {
  return buildReference(Date.now(), randomBytes(6).toString('hex'))
}

/** Page où le prestataire renvoie le client après le paiement. */
export function urlRetour(reference: string): string {
  return `${siteUrl()}/paiement/verification?ref=${encodeURIComponent(reference)}`
}

/** Page de notre site qui envoie le client sur la page de paiement. */
export function cheminPortail(reference: string): string {
  return `/paiement/${encodeURIComponent(reference)}/portail`
}

type Champs = Record<string, string | number>

function texteErreur(json: Record<string, unknown>): string {
  const text = json.details ?? json.error ?? json.message
  return typeof text === 'string' && text ? text.slice(0, 200) : 'réponse inattendue'
}

/**
 * Appel au portail. Retourne le statut HTTP et le corps JSON.
 * WHY: on lit le texte avant de le décoder — une page HTML signale un
 * blocage, qui ne doit jamais être pris pour un refus ou un échec de paiement.
 */
async function portail(
  chemin: string,
  step: PortailStep,
  form?: Champs,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const site = siteUrl()
  const headers: Record<string, string> = {
    'User-Agent': process.env.PAIEMENT_PORTAIL_USER_AGENT?.trim() || USER_AGENT_PAR_DEFAUT,
    Origin: site,
    Referer: `${site}/`,
    Accept: 'application/json',
  }
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded'

  let response: Response
  let texte: string
  try {
    response = await fetch(`${portailUrl()}/${chemin}`, {
      method: form ? 'POST' : 'GET',
      headers,
      body: form ? new URLSearchParams(Object.entries(form).map(([k, v]) => [k, String(v)])).toString() : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    texte = await response.text()
  } catch {
    throw new PortailError('reseau', 'Portail injoignable', undefined, step)
  }
  if (texte.trimStart().startsWith('<')) {
    throw new PortailError('bloque', 'Portail bloqué (réponse HTML)', response.status, step)
  }
  let json: unknown
  try {
    json = JSON.parse(texte)
  } catch {
    throw new PortailError('reseau', 'Réponse du portail illisible', response.status, step)
  }
  if (!json || typeof json !== 'object') {
    throw new PortailError('reseau', 'Réponse du portail illisible', response.status, step)
  }
  return { status: response.status, json: json as Record<string, unknown> }
}

function exigerSucces(status: number, json: Record<string, unknown>, step: PortailStep): Record<string, unknown> {
  if (status >= 500) throw new PortailError('reseau', texteErreur(json), status, step)
  if (status >= 400 || json.success !== true) throw new PortailError('refus', texteErreur(json), status, step)
  return (json.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>
}

export interface LancerPaiementInput {
  reference: string
  /** Montant en FCFA entiers, calculé par le serveur. */
  amount: number
  description: string
  /** Numéro du client, tous formats ; remplacé par un numéro fixe s'il n'est pas gabonais. */
  payerPhone?: string | null
  payerName: string
  payerEmail?: string | null
  /** Identifiant du client chez nous (facultatif). */
  userId?: string | null
}

export interface Facture {
  billId: string
  /** Adresse de la page de paiement, vers laquelle la facture est postée. */
  postUrl: string
}

/**
 * Inscrit le paiement « en attente » au portail puis crée la facture.
 * WHY: l'inscription est obligatoire — c'est elle que le portail met à jour
 * quand le paiement est confirmé ; sans elle le statut resterait introuvable.
 * La ligne « en attente » doit déjà être enregistrée chez nous avant l'appel.
 *
 * @example
 * const { billId, postUrl } = await lancerPaiementPortail({ reference: nouvelleReference(),
 *   amount: 25000, description: 'Formation Excel', payerPhone: '+241 77 12 34 56', payerName: 'Jean Client' })
 */
export async function lancerPaiementPortail(input: LancerPaiementInput): Promise<Facture> {
  if (!isAmountPayable(input.amount)) throw new PortailError('refus', 'Montant invalide')
  const numero =
    toLocalMsisdn(input.payerPhone ?? '') ??
    toLocalMsisdn(process.env.PAIEMENT_PORTAIL_NUMERO ?? '') ??
    NUMERO_PAR_DEFAUT
  const description = shortDescription(input.description)

  const inscription: Champs = {
    external_reference: input.reference,
    amount: input.amount,
    phone_number: numero,
    description,
  }
  if (input.userId) inscription.user_id = input.userId
  const init = await portail('init.php', 'inscription', inscription)
  exigerSucces(init.status, init.json, 'inscription')

  const facture = await portail('portal.php?format=json', 'facture', {
    amount: input.amount,
    short_description: description,
    reference: input.reference,
    email: input.payerEmail?.trim() || process.env.PAIEMENT_PORTAIL_EMAIL?.trim() || EMAIL_PAR_DEFAUT,
    msisdn: toInternationalMsisdn(numero),
    name: (input.payerName.trim() || 'Client').slice(0, MAX_NOM_LENGTH),
    callback_url: urlRetour(input.reference),
    expiry_period: VALIDITE_FACTURE_MINUTES,
    format: 'json',
  })
  const data = exigerSucces(facture.status, facture.json, 'facture')
  const billId = data.bill_id
  const postUrl = data.post_url
  if ((typeof billId !== 'string' && typeof billId !== 'number') || !String(billId)) {
    throw new PortailError('reseau', 'Facture créée sans identifiant lisible', facture.status, 'facture')
  }
  // WHY: `portal_url` n'est jamais utilisé — il recrée une facture à chaque visite.
  if (typeof postUrl !== 'string' || !estUrlHttps(postUrl)) {
    throw new PortailError('reseau', 'Adresse de paiement illisible', facture.status, 'facture')
  }
  return { billId: String(billId), postUrl }
}

/** Seule une adresse https est acceptée comme page de paiement. */
export function estUrlHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export interface EtatPortail {
  issue: IssuePortail
  /** Montant réellement payé ; fiable seulement quand `issue` vaut « paye ». */
  montant: number | null
  transactionId: string | null
  paymentSystem: string | null
  /** Réponse brute, conservée en cas de litige. */
  brut: Record<string, unknown>
}

/**
 * Lit le statut d'une référence au portail. Lève `PortailError` si le portail
 * ne répond pas : l'appelant laisse alors le paiement « en attente ».
 */
export async function lireStatutPortail(reference: string): Promise<EtatPortail> {
  const { status, json } = await portail(
    `check_status.php?external_reference=${encodeURIComponent(reference)}`,
    'statut',
  )
  if (status >= 500) throw new PortailError('reseau', texteErreur(json), status, 'statut')
  const data = (json.data && typeof json.data === 'object' ? json.data : {}) as Record<string, unknown>
  const texte = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : null)
  const montant = Number(data.amount)
  return {
    issue: readPortalStatus(data),
    montant: Number.isFinite(montant) && data.amount !== null && data.amount !== undefined ? montant : null,
    transactionId: texte(data.transaction_id),
    paymentSystem: texte(data.payment_system),
    brut: data,
  }
}
