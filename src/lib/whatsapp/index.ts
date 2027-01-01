// ============================================
// Client WAHA (WhatsApp HTTP API, auto-hébergé) — Envoi WhatsApp Studia Academy
// ============================================
// https://waha.devlike.pro — remplace Whapi.
// Variables : WAHA_BASE_URL, WAHA_API_KEY, WAHA_SESSION (défaut "default").

import { getAppConfig } from '@/lib/config/app-config'

const DEFAULT_SESSION = 'default'
const REQUEST_TIMEOUT_MS = 15_000

export interface WahaConfig {
  baseUrl: string
  apiKey: string
  session: string
}

/** Configuration WAHA lue dans l'environnement, ou null si elle est incomplète. Serveur uniquement. */
export function getConfig(): WahaConfig | null {
  const baseUrl = process.env.WAHA_BASE_URL
  const apiKey = process.env.WAHA_API_KEY
  if (!baseUrl || !apiKey) return null
  return {
    baseUrl: baseUrl.replace(/\/+$/, ''),
    apiKey,
    session: process.env.WAHA_SESSION || DEFAULT_SESSION,
  }
}

/** Numéro national gabonais à 9 chiffres, 0 compris (« 077670158 »). */
const estNationalAvecZero = (chiffres: string) => chiffres.length === 9 && chiffres.startsWith('0')

/**
 * Normalise un numéro de téléphone gabonais au format international.
 * Ex: "077 67 01 58" → "24177670158" ; ancien format "07 67 01 58" → "24107670158"
 *
 * WHY: au Gabon, un numéro à 9 chiffres (077 67 01 58) perd son 0 national à
 * l'international (+241 77 67 01 58). Les anciens numéros à 8 chiffres
 * (07 67 01 58) gardaient leur 0 (+241 07 67 01 58) : ils restent inchangés.
 * Un numéro saisi avec l'indicatif ET le 0 (+241 077 …) est corrigé aussi.
 */
export function normalizePhone(phone: string): string {
  const { dialCode, keepsLeadingZero } = getAppConfig().country
  let cleaned = phone.replace(/[\s\-().+]/g, '')
  // Retirer le préfixe international 00
  if (cleaned.startsWith('00')) cleaned = cleaned.slice(2)
  // Déjà au format international du pays configuré
  if (cleaned.startsWith(dialCode)) {
    const local = cleaned.slice(dialCode.length)
    return estNationalAvecZero(local) ? dialCode + local.slice(1) : cleaned
  }
  // Numéro national à 9 chiffres : le 0 tombe
  if (estNationalAvecZero(cleaned)) return dialCode + cleaned.slice(1)
  // Ancien numéro local (commence par 0) : on ajoute l'indicatif, en gardant le 0 si le pays le conserve
  if (cleaned.startsWith('0')) return dialCode + (keepsLeadingZero ? cleaned : cleaned.slice(1))
  // Numéro local court sans 0 (saisie incomplète) → indicatif du pays
  if (cleaned.length <= 8) return dialCode + cleaned
  // Sinon : numéro étranger déjà préfixé de son indicatif
  return cleaned
}

/**
 * Valide qu'un numéro normalisé est plausible (8 à 15 chiffres, E.164).
 *
 * @example
 * isValidPhone(normalizePhone('06 12 34 56')) // true
 * isValidPhone('abc') // false
 */
export function isValidPhone(normalized: string): boolean {
  return /^[1-9]\d{7,14}$/.test(normalized)
}

/** Identifiant de discussion WAHA pour un contact individuel. */
export function toChatId(phone: string): string {
  return `${normalizePhone(phone)}@c.us`
}

/** Préfixes d'avant la renumérotation gabonaise : 02, 04, 05, 06, 07 → 062, 074, 065, 066, 077. */
const RENUMEROTES_GABON = /^241(?:62|65|66|74|77)\d{6}$/

/**
 * Ancienne écriture d'un numéro gabonais, ou null s'il n'en a pas.
 * WHY: un compte WhatsApp ouvert avant la renumérotation garde souvent son
 * ancien identifiant : 066 62 29 76 y reste +241 06 62 29 76.
 *
 * @example
 * ancienNumeroGabon('24177670158') // '24107670158'
 */
export function ancienNumeroGabon(normalized: string): string | null {
  return RENUMEROTES_GABON.test(normalized) ? `2410${normalized.slice(4)}` : null
}

/** Adresse d'une discussion, avec le numéro que WhatsApp lui connaît. */
export interface ChatTrouve {
  chatId: string
  phone: string
}

/** Discussion d'un numéro d'après WhatsApp ; null si pas de compte, undefined si la réponse est inconnue. */
async function chatDuNumero(config: WahaConfig, phone: string): Promise<ChatTrouve | null | undefined> {
  const params = new URLSearchParams({ phone, session: config.session })
  try {
    const res = await fetch(`${config.baseUrl}/api/contacts/check-exists?${params}`, {
      headers: { Accept: 'application/json', 'X-Api-Key': config.apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!res.ok) return undefined
    const data = (await res.json()) as { numberExists?: unknown; chatId?: unknown; pn?: unknown }
    if (data.numberExists === false) return null
    if (data.numberExists !== true) return undefined
    const chatId = typeof data.chatId === 'string' && data.chatId ? data.chatId : `${phone}@c.us`
    // Le numéro du compte peut différer de celui demandé (ancienne écriture).
    const connu = [data.pn, chatId].find((v): v is string => typeof v === 'string' && /^\d+@c\.us$/.test(v))
    return { chatId, phone: connu ? connu.slice(0, -'@c.us'.length) : phone }
  } catch {
    return undefined
  }
}

/**
 * Après un envoi refusé : l'adresse sous laquelle WhatsApp connaît ce numéro.
 *
 * WHY: pour un contact à qui l'on n'a jamais écrit, WhatsApp refuse souvent
 * « numéro@c.us » (« No LID for user ») alors que le compte existe ; il faut
 * écrire à l'adresse que renvoie check-exists (xxx@lid, ou l'ancien numéro).
 * Si le numéro actuel n'a pas de compte, on essaie son ancienne écriture.
 *
 * Null si WhatsApp ne répond pas clairement : jamais de second envoi sur un doute.
 * La même adresse n'est rendue que si `adresseInconnue` : ce refus a lieu avant
 * tout envoi, et la recherche du numéro peut suffire à le lever.
 */
export async function trouverAutreChat(chatId: string, adresseInconnue = false): Promise<ChatTrouve | null> {
  const config = getConfig()
  if (!config || !chatId.endsWith('@c.us')) return null
  const actuel = chatId.slice(0, -'@c.us'.length)
  let trouve = await chatDuNumero(config, actuel)
  if (trouve === null) {
    const ancien = ancienNumeroGabon(actuel)
    if (ancien) trouve = await chatDuNumero(config, ancien)
  }
  return trouve && (adresseInconnue || trouve.chatId !== chatId) ? trouve : null
}

/** Vrai si WhatsApp a refusé faute de connaître l'adresse. Le corps n'est jamais journalisé (il contient le numéro). */
async function estAdresseInconnue(res: Response): Promise<boolean> {
  return (await res.text().catch(() => '')).includes('No LID for user')
}

async function wahaRequest(
  config: WahaConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
): Promise<Response> {
  return fetch(`${config.baseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Api-Key': config.apiKey,
    },
    body: body ? JSON.stringify({ session: config.session, ...body }) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
}

/**
 * Envoie un message texte WhatsApp via WAHA.
 * Retourne true si succès, false sinon (sans throw pour ne pas casser un worker).
 *
 * @example
 * await sendWhatsApp('06 12 34 56', 'Bonjour 👋')
 */
export async function sendWhatsApp(phone: string, message: string): Promise<boolean> {
  const config = getConfig()
  if (!config) {
    console.warn('[waha] WAHA_BASE_URL / WAHA_API_KEY absents, envoi ignoré')
    return false
  }

  const normalized = normalizePhone(phone)
  if (!isValidPhone(normalized)) {
    console.warn('[waha] numéro invalide, envoi ignoré')
    return false
  }

  try {
    const chatId = `${normalized}@c.us`
    let response = await wahaRequest(config, 'POST', '/api/sendText', { chatId, text: message })
    if (!response.ok) {
      const autre = await trouverAutreChat(chatId, await estAdresseInconnue(response))
      if (autre) response = await wahaRequest(config, 'POST', '/api/sendText', { chatId: autre.chatId, text: message })
    }
    if (!response.ok) {
      // WHY: ne pas journaliser le corps (peut contenir le numéro du destinataire).
      console.error(`[waha] Erreur envoi ${response.status}`)
      return false
    }
    return true
  } catch (error) {
    console.error('[waha] Exception envoi:', error instanceof Error ? error.name : 'unknown')
    return false
  }
}

/**
 * Numéro de téléphone (chiffres, sans « + ») associé à un identifiant
 * WhatsApp « xxx@lid ». Retourne null si inconnu ou WAHA injoignable.
 * Endpoint vérifié : GET /api/{session}/lids/{lid} → { lid, pn: "241…@c.us" }.
 */
export async function resolveLidToPhone(lidChatId: string): Promise<string | null> {
  const config = getConfig()
  if (!config || !lidChatId.endsWith('@lid')) return null
  const lid = lidChatId.slice(0, -'@lid'.length)
  try {
    const res = await fetch(
      `${config.baseUrl}/api/${encodeURIComponent(config.session)}/lids/${encodeURIComponent(lid)}`,
      {
        headers: { Accept: 'application/json', 'X-Api-Key': config.apiKey },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    )
    if (!res.ok) return null
    const data = (await res.json()) as { pn?: unknown }
    const pn = typeof data.pn === 'string' ? data.pn.split('@')[0].replace(/\D/g, '') : ''
    return pn || null
  } catch {
    return null
  }
}

/** Erreur d'envoi WAHA, avec un message affichable à l'équipe. */
export class WahaSendError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** WhatsApp ne connaissait pas l'adresse : rien n'est parti (voir trouverAutreChat). */
    readonly adresseInconnue = false,
  ) {
    super(message)
    this.name = 'WahaSendError'
  }
}

async function postAndReturnMessage(path: string, body: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
  const config = getConfig()
  if (!config) throw new WahaSendError('WhatsApp non configuré (WAHA_BASE_URL / WAHA_API_KEY)', null)
  let res: Response
  try {
    res = await fetch(`${config.baseUrl}${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Api-Key': config.apiKey },
      body: JSON.stringify({ session: config.session, ...body }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new WahaSendError('Service WhatsApp injoignable', null)
  }
  if (!res.ok) {
    throw new WahaSendError(`Envoi refusé par WhatsApp (code ${res.status})`, res.status, await estAdresseInconnue(res))
  }
  return res.json().catch(() => null)
}

/**
 * Envoie un texte dans une discussion existante (chatId @lid ou @c.us) et
 * renvoie le message WAHA créé (identifiant, horodatage, accusé).
 * Endpoint vérifié : POST /api/sendText.
 */
export async function sendTextToChat(chatId: string, text: string): Promise<unknown> {
  return postAndReturnMessage('/api/sendText', { chatId, text }, REQUEST_TIMEOUT_MS)
}

export type OutgoingMediaKind = 'image' | 'video' | 'document'

/**
 * Envoie un fichier (base64) dans une discussion. Endpoints vérifiés :
 * POST /api/sendImage, /api/sendVideo, /api/sendFile — file: { mimetype, filename, data }.
 */
export async function sendMediaToChat(
  chatId: string,
  kind: OutgoingMediaKind,
  file: { mimetype: string; filename: string; base64: string },
  caption?: string,
): Promise<unknown> {
  const path = kind === 'image' ? '/api/sendImage' : kind === 'video' ? '/api/sendVideo' : '/api/sendFile'
  return postAndReturnMessage(
    path,
    {
      chatId,
      caption: caption || undefined,
      file: { mimetype: file.mimetype, filename: file.filename, data: file.base64 },
    },
    120_000,
  )
}

/**
 * Derniers messages d'une discussion, côté WAHA (reprise d'historique).
 * Endpoint vérifié : GET /api/{session}/chats/{chatId}/messages
 * (limit, downloadMedia). Retourne [] en cas d'erreur.
 */
export async function fetchChatMessages(chatId: string, limit = 100): Promise<unknown[]> {
  const config = getConfig()
  if (!config) return []
  const params = new URLSearchParams({ limit: String(limit), downloadMedia: 'true' })
  try {
    const res = await fetch(
      `${config.baseUrl}/api/${encodeURIComponent(config.session)}/chats/${encodeURIComponent(chatId)}/messages?${params}`,
      {
        headers: { Accept: 'application/json', 'X-Api-Key': config.apiKey },
        signal: AbortSignal.timeout(60_000),
      },
    )
    if (!res.ok) return []
    const data = (await res.json()) as unknown
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

/**
 * Récupère un fichier média stocké par WAHA (chemin /api/files/...), avec la
 * clé serveur. Le navigateur ne voit jamais la clé : la route de relais
 * renvoie ce flux.
 */
export async function fetchWahaFile(path: string): Promise<Response | null> {
  const config = getConfig()
  if (!config || !path.startsWith('/api/files/') || path.includes('..')) return null
  try {
    const res = await fetch(`${config.baseUrl}${path}`, {
      headers: { 'X-Api-Key': config.apiKey },
      signal: AbortSignal.timeout(60_000),
    })
    return res.ok ? res : null
  } catch {
    return null
  }
}

/**
 * Marque une discussion comme lue (double coche bleue). Recommandé par WAHA
 * avant de répondre à un message entrant, pour limiter le risque de blocage.
 */
export async function markChatSeen(chatId: string): Promise<void> {
  const config = getConfig()
  if (!config) return
  try {
    await wahaRequest(config, 'POST', '/api/sendSeen', { chatId })
  } catch {
    // Non bloquant
  }
}

// ── Templates de messages ───────────────────

export function messageRapportEleve(params: {
  prenom: string
  titre: string
  note: number | string
  sur: number | string
  mention: string
  lienRapport: string
  nomProf: string
}): string {
  return `Bonjour ${params.prenom} 👋
Votre devoir *${params.titre}* a été corrigé.
📊 Note : *${params.note}/${params.sur}* — ${params.mention}
🔗 Rapport détaillé : ${params.lienRapport}
— ${params.nomProf} via Studia Academy`
}

export function messageBilanClasse(params: {
  titre: string
  nbRendus: number
  nbEleves: number
  moyenne: number | string
  max: number | string
  min: number | string
  lienDashboard: string
}): string {
  return `📋 Bilan devoir *${params.titre}*
👥 ${params.nbRendus}/${params.nbEleves} copies reçues
📈 Moyenne : ${params.moyenne}/20
🏆 Max : ${params.max}/20 · Min : ${params.min}/20
🔗 Tableau complet : ${params.lienDashboard}`
}

export function messageParent(params: {
  prenom: string
  matiere: string
  note: number | string
  sur: number | string
  mention: string
  lienRapport: string
}): string {
  return `Bonjour,
Résultat de ${params.prenom} en ${params.matiere} :
*${params.note}/${params.sur}* — ${params.mention}
🔗 Rapport : ${params.lienRapport}`
}
