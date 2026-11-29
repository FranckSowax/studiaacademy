// ============================================
// eBilling (Billing Easy / SHAP) — client HTTP, serveur uniquement
// ============================================
// Deux authentifications distinctes : jeton Bearer pour créer une facture et
// envoyer le push USSD, Basic auth pour lire l'état d'une facture.
// Ne jamais importer ce fichier depuis un composant client.

import { PAYMENT_SYSTEM_NAME, shortDescription, type MobileMoneyMethod } from './rules'

const TIMEOUT_MS = 20_000
const DEFAULT_TOKEN_TTL_S = 3600
const TOKEN_SAFETY_MARGIN_S = 60

/**
 * `config` : variables manquantes. `refus` : eBilling a répondu non.
 * `reseau` : timeout, 5xx ou réponse illisible — l'issue réelle est inconnue.
 */
export type EbillingErrorKind = 'config' | 'refus' | 'reseau'

/** Appel au prestataire qui a échoué : sert à diagnostiquer un refus dans les journaux. */
export type EbillingStep = 'authentification' | 'facture' | 'push' | 'etat'

export class EbillingError extends Error {
  constructor(
    public readonly kind: EbillingErrorKind,
    message: string,
    public readonly status?: number,
    public readonly step?: EbillingStep,
  ) {
    super(message)
    this.name = 'EbillingError'
  }
}

interface EbillingConfig {
  apiId: string
  apiSecret: string
  authUrl: string
  createInvoiceUrl: string
  ussdPushUrl: string
  userName: string
  sharedKey: string
  serverUrl: string
}

const ENV_KEYS = {
  apiId: 'EBILLING_API_ID',
  apiSecret: 'EBILLING_API_SECRET',
  authUrl: 'EBILLING_AUTH_URL',
  createInvoiceUrl: 'EBILLING_CREATE_INVOICE_URL',
  ussdPushUrl: 'EBILLING_SEND_USSD_PUSH_URL',
  userName: 'EBILLING_USER_NAME',
  sharedKey: 'EBILLING_SHARED_KEY',
  serverUrl: 'EBILLING_SERVER_URL',
} as const satisfies Record<keyof EbillingConfig, string>

/** Toutes les variables eBilling sont-elles présentes ? */
export function isEbillingConfigured(): boolean {
  return Object.values(ENV_KEYS).every((key) => Boolean(process.env[key]?.trim()))
}

function getConfig(): EbillingConfig {
  const config = {} as EbillingConfig
  for (const [field, key] of Object.entries(ENV_KEYS) as [keyof EbillingConfig, string][]) {
    const value = process.env[key]?.trim()
    if (!value) throw new EbillingError('config', `${key} manquant`)
    config[field] = value
  }
  return config
}

let cachedToken: { value: string; expiresAt: number } | null = null

/** Vide le jeton en cache (tests, ou après une erreur d'appel). */
export function resetEbillingToken(): void {
  cachedToken = null
}

/**
 * Appel HTTP avec délai maximal. Retourne le statut et le corps JSON (ou null).
 * WHY: on ne propage jamais l'objet d'erreur HTTP — il contient les en-têtes,
 * donc les identifiants.
 */
async function call(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
  let response: Response
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
  } catch {
    throw new EbillingError('reseau', 'eBilling injoignable')
  }
  const body: unknown = await response.json().catch(() => null)
  return { status: response.status, body }
}

function errorText(body: unknown): string {
  const record = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const text = record.error_description ?? record.message
  return typeof text === 'string' && text ? text.slice(0, 200) : 'réponse inattendue'
}

function fail(status: number, body: unknown, step: EbillingStep): never {
  throw new EbillingError(status >= 500 ? 'reseau' : 'refus', errorText(body), status, step)
}

async function getToken(config: EbillingConfig): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value

  const { status, body } = await call(config.authUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ api_id: config.apiId, api_secret: config.apiSecret }).toString(),
  })
  const record = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const token = record.access_token
  if (status >= 400 || typeof token !== 'string' || !token) fail(status, body, 'authentification')

  const ttl = typeof record.expires_in === 'number' && record.expires_in > 0 ? record.expires_in : DEFAULT_TOKEN_TTL_S
  cachedToken = { value: token, expiresAt: Date.now() + Math.max(ttl - TOKEN_SAFETY_MARGIN_S, 0) * 1000 }
  return token
}

async function bearerPost(url: string, payload: unknown, step: EbillingStep): Promise<unknown> {
  const config = getConfig()
  const token = await getToken(config)
  try {
    const { status, body } = await call(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (status >= 400) fail(status, body, step)
    return body
  } catch (error) {
    resetEbillingToken()
    throw error
  }
}

export interface CreateInvoiceInput {
  amount: number
  /** Référence unique côté Studia (envoyée dans `label`). */
  reference: string
  description: string
  payerMsisdn: string
  payerLastName: string
  payerFirstName?: string
  payerEmail?: string
}

/**
 * Crée une facture et retourne son `bill_id`.
 *
 * @example
 * const billId = await createInvoice({ amount: 95000, reference: 'STU-F1-0001-1700000000',
 *   description: 'Inscription STU-F1-0001', payerMsisdn: '077123456', payerLastName: 'Nom' })
 */
export async function createInvoice(input: CreateInvoiceInput): Promise<string> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new EbillingError('refus', 'Montant invalide')
  }
  const body = await bearerPost(getConfig().createInvoiceUrl, {
    payer_email: input.payerEmail ?? '',
    payer_msisdn: input.payerMsisdn,
    amount: input.amount,
    short_description: shortDescription(input.description),
    label: input.reference,
    payer_last_name: input.payerLastName,
    // WHY: champ obligatoire côté eBilling, même vide.
    payer_first_name: input.payerFirstName ?? '',
  }, 'facture')
  const bills = (body as { e_bills?: { bill_id?: unknown }[] } | null)?.e_bills
  const billId = Array.isArray(bills) ? bills[0]?.bill_id : undefined
  if (typeof billId !== 'string' && typeof billId !== 'number') {
    throw new EbillingError('reseau', 'Facture créée sans identifiant lisible')
  }
  return String(billId)
}

/** Envoie la demande de validation USSD sur le téléphone du payeur. */
export async function sendUssdPush(billId: string, method: MobileMoneyMethod, payerMsisdn: string): Promise<void> {
  await bearerPost(getConfig().ussdPushUrl, {
    bill_id: billId,
    payment_system_name: PAYMENT_SYSTEM_NAME[method],
    payer_msisdn: payerMsisdn,
  }, 'push')
}

export interface BillState {
  state: string | null
  psTransactionId: string | null
  paymentSystemName: string | null
}

/** Lit l'état d'une facture (Basic auth, domaine distinct de la création). */
export async function getBillState(billId: string): Promise<BillState> {
  const config = getConfig()
  const basic = Buffer.from(`${config.userName}:${config.sharedKey}`).toString('base64')
  const { status, body } = await call(`${config.serverUrl.replace(/\/+$/, '')}/${encodeURIComponent(billId)}`, {
    method: 'GET',
    headers: { Authorization: `Basic ${basic}`, Accept: '*/*' },
  })
  if (status >= 400) fail(status, body, 'etat')
  if (!body || typeof body !== 'object') throw new EbillingError('reseau', 'État de facture illisible')
  const record = body as Record<string, unknown>
  const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : null)
  return {
    state: text(record.state),
    psTransactionId: text(record.ps_transaction_id),
    paymentSystemName: text(record.payment_system_name),
  }
}
