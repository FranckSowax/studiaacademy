// ============================================
// Diffusion : adaptateurs de canaux (serveur uniquement)
// ============================================
// WhatsApp (WAHA auto-hébergé) et Meta (Facebook, Instagram). Chaque fonction renvoie
// { ok, error?, skipped? } et ne lève jamais : un canal qui échoue n'arrête pas les autres.
// Les erreurs sont lisibles et tronquées à 300 caractères.

import { getConfig as getWahaConfig } from '@/lib/whatsapp'

export interface SendResult {
  ok: boolean
  error?: string
  skipped?: 'not_configured'
}

const short = (text: string) => text.slice(0, 300)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const WAHA_TIMEOUT_MS = 60_000

// ---------------- WhatsApp (WAHA) ----------------

async function wahaFetch(path: string, init: { method?: 'GET' | 'POST'; body?: Record<string, unknown> } = {}): Promise<Response | null> {
  const config = getWahaConfig()
  if (!config) return null
  return fetch(`${config.baseUrl}${path}`, {
    method: init.method ?? 'GET',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Api-Key': config.apiKey },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(WAHA_TIMEOUT_MS),
  })
}

const session = () => encodeURIComponent(getWahaConfig()?.session ?? 'default')

export interface WhatsAppHealth {
  ok: boolean
  status: string
}

/** Santé de la session WAHA : un seul état vaut « connecté », WORKING. */
export async function whatsappHealth(): Promise<WhatsAppHealth> {
  if (!getWahaConfig()) return { ok: false, status: 'NOT_CONFIGURED' }
  try {
    const res = await wahaFetch(`/api/sessions/${session()}`)
    if (!res) return { ok: false, status: 'NOT_CONFIGURED' }
    if (res.status === 404) return { ok: false, status: 'NO_SESSION' }
    if (!res.ok) return { ok: false, status: `HTTP_${res.status}` }
    const data = (await res.json().catch(() => ({}))) as { status?: string }
    const status = data.status || 'UNKNOWN'
    return { ok: status === 'WORKING', status }
  } catch {
    return { ok: false, status: 'UNREACHABLE' }
  }
}

/** Phrase claire pour l'équipe, avec le geste à faire. */
export function whatsappDownMessage(status: string): string {
  if (status === 'NOT_CONFIGURED') return "WhatsApp n'est pas configuré (WAHA_BASE_URL / WAHA_API_KEY sur Railway)."
  if (status === 'SCAN_QR_CODE') return 'Canal WhatsApp déconnecté : rescannez le QR code de la session WAHA.'
  if (status === 'UNREACHABLE') return 'Le serveur WhatsApp (WAHA) ne répond pas : vérifiez le service WAHA sur Railway.'
  return `Canal WhatsApp indisponible (statut ${status}) : reconnectez la session WAHA.`
}

export interface WaGroup {
  id: string
  name: string
  participantsCount: number | null
}
export interface WaChannel {
  id: string
  name: string
  subscribers: number | null
}

/** Groupes WhatsApp du numéro connecté (null si WAHA ne répond pas). Formes de réponse variables selon le moteur. */
export async function listWhatsAppGroups(): Promise<WaGroup[] | null> {
  try {
    const res = await wahaFetch(`/api/${session()}/groups?limit=200`)
    if (!res?.ok) return null
    const data = (await res.json().catch(() => null)) as unknown
    const list: unknown[] = Array.isArray(data) ? data : data && typeof data === 'object' ? Object.values(data) : []
    const groups: WaGroup[] = []
    for (const g of list) {
      if (!g || typeof g !== 'object') continue
      const o = g as Record<string, unknown>
      const rawId = o.id
      const id = typeof rawId === 'string' ? rawId : rawId && typeof rawId === 'object' ? String((rawId as Record<string, unknown>)._serialized ?? '') : ''
      if (!id.endsWith('@g.us')) continue
      const meta = (o.groupMetadata || {}) as Record<string, unknown>
      const name = String(o.subject ?? o.name ?? meta.subject ?? id)
      const participants = Array.isArray(o.participants) ? o.participants.length : typeof o.size === 'number' ? o.size : null
      groups.push({ id, name, participantsCount: participants })
    }
    return groups.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  } catch {
    return null
  }
}

/** Chaînes WhatsApp (…@newsletter) dont le numéro connecté est propriétaire. */
export async function listWhatsAppChannels(): Promise<WaChannel[] | null> {
  try {
    const res = await wahaFetch(`/api/${session()}/channels?role=OWNER`)
    if (!res?.ok) return null
    const data = (await res.json().catch(() => null)) as unknown
    if (!Array.isArray(data)) return []
    return data
      .map((c) => c as Record<string, unknown>)
      .filter((c) => typeof c.id === 'string' && c.id.endsWith('@newsletter'))
      .map((c) => ({ id: String(c.id), name: String(c.name ?? c.id), subscribers: typeof c.subscribersCount === 'number' ? c.subscribersCount : null }))
  } catch {
    return null
  }
}

async function wahaPost(path: string, body: Record<string, unknown>): Promise<SendResult> {
  if (!getWahaConfig()) return { ok: false, skipped: 'not_configured' }
  try {
    const res = await wahaFetch(path, { method: 'POST', body })
    if (!res) return { ok: false, skipped: 'not_configured' }
    if (res.ok) return { ok: true }
    // WHY: le corps WAHA peut contenir un identifiant de groupe ; on n'en garde qu'un extrait court.
    const detail = await res.text().catch(() => '')
    return { ok: false, error: short(`Envoi refusé par WhatsApp (code ${res.status}) ${detail.slice(0, 150)}`.trim()) }
  } catch (error) {
    return { ok: false, error: short(`Service WhatsApp injoignable : ${error instanceof Error ? error.name : 'erreur'}`) }
  }
}

const mimeOf = (url: string, kind: 'image' | 'video') =>
  kind === 'video' ? 'video/mp4' : /\.png(\?|$)/i.test(url) ? 'image/png' : /\.webp(\?|$)/i.test(url) ? 'image/webp' : 'image/jpeg'

/** Texte vers un groupe (…@g.us) ou une chaîne (…@newsletter). */
export function waSendText(chatId: string, text: string): Promise<SendResult> {
  return wahaPost('/api/sendText', { session: getWahaConfig()?.session, chatId, text })
}

/** Image ou vidéo légendée vers un groupe ou une chaîne (WAHA télécharge l'URL publique). */
export function waSendMedia(chatId: string, url: string, kind: 'image' | 'video', caption: string): Promise<SendResult> {
  const file: Record<string, string> = { url, mimetype: mimeOf(url, kind) }
  if (kind === 'video') file.filename = 'video.mp4'
  return wahaPost(kind === 'video' ? '/api/sendVideo' : '/api/sendImage', { session: getWahaConfig()?.session, chatId, caption, file })
}

/** Statut WhatsApp (story) image ou vidéo, visible par les contacts. */
export function waSendStatus(url: string, kind: 'image' | 'video', caption: string): Promise<SendResult> {
  return wahaPost(`/api/${session()}/status/${kind}`, { file: { url, mimetype: mimeOf(url, kind) }, caption })
}

// ---------------- Meta (Facebook, Instagram) ----------------

const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v23.0'}`
export const metaFacebookConfigured = () => !!(process.env.META_PAGE_ID && process.env.META_PAGE_TOKEN)
export const metaInstagramConfigured = () => !!(process.env.META_IG_USER_ID && process.env.META_PAGE_TOKEN)

type GraphResult = { ok: boolean; data: Record<string, unknown>; error?: string }

async function graph(path: string, params: Record<string, unknown>, method: 'POST' | 'GET' = 'POST'): Promise<GraphResult> {
  const token = process.env.META_PAGE_TOKEN as string
  try {
    const url = new URL(`${GRAPH()}${path}`)
    let init: RequestInit = { method, signal: AbortSignal.timeout(60_000) }
    if (method === 'GET') {
      for (const [k, v] of Object.entries({ ...params, access_token: token })) url.searchParams.set(k, String(v))
    } else {
      init = { ...init, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...params, access_token: token }) }
    }
    const res = await fetch(url, init)
    const data = ((await res.json().catch(() => ({}))) || {}) as Record<string, unknown>
    if (!res.ok || data.error) {
      const err = (data.error || {}) as Record<string, unknown>
      return { ok: false, data, error: short(`Graph ${res.status} : ${String(err.message ?? 'erreur')} (code ${String(err.code ?? '?')})`) }
    }
    return { ok: true, data }
  } catch (error) {
    return { ok: false, data: {}, error: short(`Graph injoignable : ${error instanceof Error ? error.name : 'erreur'}`) }
  }
}

const done = (r: GraphResult): SendResult => (r.ok ? { ok: true } : { ok: false, error: r.error })

/** Publication Facebook (photo ou vidéo) sur la Page. */
export async function fbPost(url: string, kind: 'image' | 'video', message: string): Promise<SendResult> {
  if (!metaFacebookConfigured()) return { ok: false, skipped: 'not_configured' }
  const page = process.env.META_PAGE_ID
  return done(kind === 'video' ? await graph(`/${page}/videos`, { file_url: url, description: message }) : await graph(`/${page}/photos`, { url, message }))
}

/** Story Facebook (photo ou vidéo) sur la Page. */
export async function fbStory(url: string, kind: 'image' | 'video'): Promise<SendResult> {
  if (!metaFacebookConfigured()) return { ok: false, skipped: 'not_configured' }
  const page = process.env.META_PAGE_ID
  if (kind === 'image') {
    const photo = await graph(`/${page}/photos`, { url, published: false })
    if (!photo.ok) return done(photo)
    return done(await graph(`/${page}/photo_stories`, { photo_id: photo.data.id }))
  }
  const start = await graph(`/${page}/video_stories`, { upload_phase: 'start' })
  if (!start.ok) return done(start)
  const videoId = String(start.data.video_id ?? '')
  try {
    const up = await fetch(String(start.data.upload_url ?? ''), {
      method: 'POST',
      headers: { Authorization: `OAuth ${process.env.META_PAGE_TOKEN}`, file_url: url },
      signal: AbortSignal.timeout(120_000),
    })
    if (!up.ok) return { ok: false, error: `Envoi de la vidéo refusé par Facebook (${up.status})` }
  } catch {
    return { ok: false, error: 'Envoi de la vidéo vers Facebook impossible' }
  }
  // Attendre la fin du traitement (2 min au plus).
  for (let i = 0; i < 40; i++) {
    const st = await graph(`/${videoId}`, { fields: 'status' }, 'GET')
    const status = (st.data.status || {}) as Record<string, Record<string, unknown> | undefined>
    if (status.uploading_phase?.status === 'complete' && status.processing_phase?.status === 'complete') break
    if (status.processing_phase?.status === 'error') return { ok: false, error: 'Facebook a refusé la vidéo (traitement en erreur)' }
    await sleep(3000)
  }
  return done(await graph(`/${page}/video_stories`, { upload_phase: 'finish', video_id: videoId }))
}

/**
 * Instagram : conteneur, attente obligatoire de FINISHED, puis publication.
 * PIÈGE : publier avant FINISHED renvoie « Media ID is not available (9007) ».
 */
async function igPublish(params: Record<string, unknown>, isVideo: boolean): Promise<SendResult> {
  if (!metaInstagramConfigured()) return { ok: false, skipped: 'not_configured' }
  const ig = process.env.META_IG_USER_ID
  const container = await graph(`/${ig}/media`, params)
  if (!container.ok) return done(container)
  const id = String(container.data.id ?? '')
  const deadline = Date.now() + (isVideo ? 180_000 : 45_000)
  for (;;) {
    const st = await graph(`/${id}`, { fields: 'status_code,status' }, 'GET')
    const code = String(st.data.status_code ?? '')
    if (code === 'FINISHED') break
    if (code === 'ERROR' || code === 'EXPIRED') return { ok: false, error: short(`Instagram a refusé le média (${code} : ${String(st.data.status ?? '')})`) }
    if (Date.now() > deadline) return { ok: false, error: "Instagram n'a pas fini de traiter le média à temps" }
    await sleep(3000)
  }
  return done(await graph(`/${ig}/media_publish`, { creation_id: id }))
}

export function igPost(url: string, kind: 'image' | 'video', caption: string): Promise<SendResult> {
  return kind === 'video' ? igPublish({ video_url: url, media_type: 'REELS', caption }, true) : igPublish({ image_url: url, caption }, false)
}

export function igStory(url: string, kind: 'image' | 'video'): Promise<SendResult> {
  return kind === 'video' ? igPublish({ video_url: url, media_type: 'STORIES' }, true) : igPublish({ image_url: url, media_type: 'STORIES' }, false)
}
