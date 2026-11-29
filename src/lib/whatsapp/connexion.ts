// ============================================
// Connexion du compte WhatsApp (session WAHA) — serveur uniquement.
// Sert à l'écran d'administration : état de la session, QR code de
// liaison, code de liaison par numéro, redémarrage. La clé d'API de WAHA
// ne quitte jamais le serveur.
// ============================================

import { getConfig, isValidPhone, normalizePhone } from './index'

const DELAI_MS = 15_000

export type StatutSession = 'STOPPED' | 'STARTING' | 'SCAN_QR_CODE' | 'WORKING' | 'FAILED' | 'INCONNU'

export interface EtatWhatsApp {
  /** Faux si WAHA_BASE_URL ou WAHA_API_KEY manque côté application. */
  configure: boolean
  session: string
  statut: StatutSession
  /** Numéro du compte relié, en chiffres, ou null. */
  numero: string | null
  /** QR code à scanner (image en data URL), seulement quand le statut l'attend. */
  qr: string | null
  erreur: string | null
}

const STATUTS: StatutSession[] = ['STOPPED', 'STARTING', 'SCAN_QR_CODE', 'WORKING', 'FAILED']

/** Lit la réponse de WAHA sur une session : statut connu et numéro relié. */
export function interpreterSession(brut: unknown): { statut: StatutSession; numero: string | null } {
  const o = (brut && typeof brut === 'object' ? brut : {}) as { status?: unknown; me?: { id?: unknown } | null }
  const statut = STATUTS.find((s) => s === o.status) ?? 'INCONNU'
  const id = typeof o.me?.id === 'string' ? o.me.id : ''
  const numero = id.split('@')[0].split(':')[0].replace(/\D/g, '')
  return { statut, numero: numero || null }
}

/** Ce que le statut veut dire, en clair, pour l'administrateur. */
export function libelleStatut(statut: StatutSession): string {
  switch (statut) {
    case 'WORKING': return 'Connecté : les messages partent et arrivent.'
    case 'SCAN_QR_CODE': return 'En attente : scannez le QR code avec le téléphone du compte.'
    case 'STARTING': return 'Démarrage en cours, patientez quelques secondes.'
    case 'STOPPED': return 'Session arrêtée : redémarrez-la.'
    case 'FAILED': return 'Session en échec : redémarrez-la.'
    default: return 'État inconnu : WAHA ne répond pas comme attendu.'
  }
}

async function appeler(chemin: string, init: RequestInit = {}): Promise<Response> {
  const config = getConfig()
  if (!config) throw new Error('non_configure')
  return fetch(`${config.baseUrl}${chemin}`, {
    ...init,
    headers: { 'X-Api-Key': config.apiKey, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    cache: 'no-store',
    signal: AbortSignal.timeout(DELAI_MS),
  })
}

/** État de la session et, si elle l'attend, QR code de liaison. */
export async function lireEtatWhatsApp(): Promise<EtatWhatsApp> {
  const config = getConfig()
  const vide: EtatWhatsApp = {
    configure: !!config, session: config?.session ?? '', statut: 'INCONNU', numero: null, qr: null, erreur: null,
  }
  if (!config) return { ...vide, erreur: 'WhatsApp n’est pas configuré sur le serveur.' }

  try {
    const res = await appeler(`/api/sessions/${encodeURIComponent(config.session)}`)
    if (res.status === 404) return { ...vide, statut: 'STOPPED', erreur: `La session « ${config.session} » n’existe pas dans WAHA.` }
    if (!res.ok) return { ...vide, erreur: `WAHA a répondu ${res.status}.` }
    const { statut, numero } = interpreterSession(await res.json())

    let qr: string | null = null
    if (statut === 'SCAN_QR_CODE') {
      const img = await appeler(`/api/${encodeURIComponent(config.session)}/auth/qr?format=image`, {
        headers: { Accept: 'image/png' },
      })
      if (img.ok) {
        const type = img.headers.get('content-type') ?? ''
        if (type.includes('json')) {
          const j = (await img.json()) as { mimetype?: string; data?: string }
          if (j.data) qr = `data:${j.mimetype ?? 'image/png'};base64,${j.data}`
        } else {
          qr = `data:image/png;base64,${Buffer.from(await img.arrayBuffer()).toString('base64')}`
        }
      }
    }
    return { ...vide, statut, numero, qr }
  } catch {
    return { ...vide, erreur: 'WAHA est injoignable pour le moment.' }
  }
}

/** Redémarre la session (ou la démarre si elle est arrêtée). */
export async function redemarrerSession(): Promise<{ ok: boolean; erreur?: string }> {
  const config = getConfig()
  if (!config) return { ok: false, erreur: 'WhatsApp n’est pas configuré sur le serveur.' }
  const nom = encodeURIComponent(config.session)
  try {
    let res = await appeler(`/api/sessions/${nom}/restart`, { method: 'POST' })
    if (!res.ok) res = await appeler(`/api/sessions/${nom}/start`, { method: 'POST' })
    return res.ok ? { ok: true } : { ok: false, erreur: `WAHA a répondu ${res.status}.` }
  } catch {
    return { ok: false, erreur: 'WAHA est injoignable pour le moment.' }
  }
}

/**
 * Demande un code de liaison à saisir sur le téléphone (WhatsApp →
 * Appareils connectés → Connecter avec un numéro de téléphone), quand le
 * QR code ne peut pas être scanné.
 */
export async function demanderCodeLiaison(telephone: string): Promise<{ ok: boolean; code?: string; erreur?: string }> {
  const config = getConfig()
  if (!config) return { ok: false, erreur: 'WhatsApp n’est pas configuré sur le serveur.' }
  const numero = normalizePhone(telephone)
  if (!isValidPhone(numero)) return { ok: false, erreur: 'Numéro de téléphone invalide.' }
  try {
    const res = await appeler(`/api/${encodeURIComponent(config.session)}/auth/request-code`, {
      method: 'POST',
      body: JSON.stringify({ phoneNumber: numero }),
    })
    if (!res.ok) return { ok: false, erreur: `WAHA a refusé la demande (${res.status}). La session doit attendre un QR code.` }
    const j = (await res.json()) as { code?: unknown }
    return typeof j.code === 'string' && j.code ? { ok: true, code: j.code } : { ok: false, erreur: 'WAHA n’a pas renvoyé de code.' }
  } catch {
    return { ok: false, erreur: 'WAHA est injoignable pour le moment.' }
  }
}
