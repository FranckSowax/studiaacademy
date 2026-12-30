// ============================================
// Diffusion multicanal : règles de calcul PURES (aucune base, aucun réseau)
// ============================================
// Spécification : docs/prompts/diffusion-studia-academy.md. Une campagne relie un groupe
// WhatsApp à des catégories d'offres et publie, aux heures choisies, deux flux indépendants :
// les offres de la catégorie suivante (« products ») et les visuels de la médiathèque
// (« announcements »). Seule dépendance : la configuration pays / marque (lecture d'env).

import { getAppConfig } from '@/lib/config/app-config'
import { offerCard, type Offer, type OfferGroup } from '@/lib/inbox/offers-rules'

export const MAX_DRIP_SLOTS = 12
export const DRIP_CHANNELS = ['group', 'status', 'channel', 'facebook', 'instagram'] as const
export type DripChannel = (typeof DRIP_CHANNELS)[number]
export type DripChannels = Record<DripChannel, boolean>
export type DripFlux = 'products' | 'announcements'

export const PER_CHANNEL_KEYS = ['status', 'channel', 'facebook', 'facebook_posts', 'instagram', 'instagram_posts'] as const
export type PerChannelKey = (typeof PER_CHANNEL_KEYS)[number]

export const DEFAULT_PRODUCT_HOURS = [9, 12, 15, 18, 21]
export const DEFAULT_MEDIA_HOURS = [10]
/** Au-delà de 5 offres par créneau dans un groupe, c'est du spam. */
export const DRIP_MAX_PER_CATEGORY = 5
export const MAX_MEDIA_ITEMS = 60
export const MEDIA_CAPTION_MAX = 1000
export const MEDIA_KEY = 'diffusion_media'

export const GROUP_ID_PATTERN = /^[\d-]{10,31}@g\.us$/
export const CHANNEL_ID_PATTERN = /^[\d-]{10,31}@newsletter$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Clé wa_settings d'une campagne. */
export const dripSettingKey = (slot: number) => `diffusion:${slot}`
/** Nom du « rituel » au journal (playbook_log). */
export const dripRitual = (slot: number) => `diffusion:${slot}`

export function parseDripSlot(v: unknown): number {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= MAX_DRIP_SLOTS ? n : 1
}

export function nextFreeDripSlot(configured: number[]): number | null {
  const used = new Set(configured)
  for (let s = 1; s <= MAX_DRIP_SLOTS; s++) if (!used.has(s)) return s
  return null
}

export interface DripConfig {
  enabled: boolean
  name: string | null
  /** Catégories diffusées ; vide = toutes les catégories publiables. */
  categories: string[]
  group_id: string | null
  channel_id: string | null
  // Flux « offres »
  products_enabled: boolean
  product_hours: number[]
  products_channels: DripChannels
  per_category: number
  per_hour_other: number
  per_channel: Partial<Record<PerChannelKey, number>>
  cursor: number
  last_run_at: string | null
  last_item_id: string | null
  // Flux « médiathèque »
  announcements_enabled: boolean
  media_hours: number[]
  media_scope: 'all' | 'selected'
  media_ids: string[]
  media_cursor: number
  media_batch: number
  announce_channels: DripChannels
  announce_posts: { facebook: boolean; instagram: boolean }
  media_last_run_at: string | null
  media_last_item_id: string | null
}

const GROUP_ONLY: DripChannels = { group: true, status: false, channel: false, facebook: false, instagram: false }

export const DEFAULT_DRIP_CONFIG: DripConfig = {
  enabled: false,
  name: null,
  categories: [],
  group_id: null,
  channel_id: null,
  products_enabled: true,
  product_hours: DEFAULT_PRODUCT_HOURS,
  products_channels: GROUP_ONLY,
  per_category: 3,
  per_hour_other: 1,
  per_channel: {},
  cursor: 0,
  last_run_at: null,
  last_item_id: null,
  announcements_enabled: false,
  media_hours: DEFAULT_MEDIA_HOURS,
  media_scope: 'selected',
  media_ids: [],
  media_cursor: 0,
  media_batch: 0,
  announce_channels: GROUP_ONLY,
  announce_posts: { facebook: true, instagram: true },
  media_last_run_at: null,
  media_last_item_id: null,
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const int = (v: unknown, d: number, min: number, max: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d
}
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const isoOrNull = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)
const uniqueStrings = (v: unknown, max: number) =>
  Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim().slice(0, max)))] : []

/** Heures pleines 0–23, uniques et triées ; liste vide → valeur par défaut. */
export function normalizeHours(v: unknown, fallback: number[]): number[] {
  const list = Array.isArray(v) ? v : []
  const hours = [...new Set(list.map(Number).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))].sort((a, b) => a - b)
  return hours.length ? hours : [...fallback]
}

export function normalizeChannels(v: unknown, fallback: DripChannels = GROUP_ONLY): DripChannels {
  const o = obj(v)
  return Object.fromEntries(DRIP_CHANNELS.map((c) => [c, bool(o[c], fallback[c])])) as DripChannels
}

/** Fusion champ par champ : on peut cocher Instagram sans renvoyer les autres canaux. */
export function mergeChannels(current: DripChannels, patch: unknown): DripChannels {
  const o = obj(patch)
  return Object.fromEntries(DRIP_CHANNELS.map((c) => [c, typeof o[c] === 'boolean' ? o[c] : current[c]])) as DripChannels
}

/**
 * Configuration lisible quelle que soit la forme stockée : champs absents, types faux, nombres
 * hors bornes, heures en double. Ne lève jamais. Toute lecture ET toute écriture passent par elle.
 *
 * @example
 * normalizeDripConfig({}) // DEFAULT_DRIP_CONFIG
 */
export function normalizeDripConfig(raw: unknown): DripConfig {
  const o = obj(raw)
  const perChannel: Partial<Record<PerChannelKey, number>> = {}
  const pc = obj(o.per_channel)
  for (const k of PER_CHANNEL_KEYS) {
    if (pc[k] === undefined || pc[k] === null) continue
    const min = k.endsWith('_posts') ? 0 : 1
    perChannel[k] = int(pc[k], min, min, DRIP_MAX_PER_CATEGORY)
  }
  const posts = obj(o.announce_posts)
  const group = str(o.group_id, 40)
  const channel = str(o.channel_id, 40)
  const mediaIds = uniqueStrings(o.media_ids, 40).filter((id) => UUID_RE.test(id))
  return {
    enabled: bool(o.enabled, DEFAULT_DRIP_CONFIG.enabled),
    name: str(o.name, 60),
    // WHY: les campagnes enregistrées avant le 30/12/2026 gardent l'ancien nom de la catégorie.
    categories: uniqueStrings(o.categories, 80).map((c) => (c.toLowerCase() === 'upgrade métier' ? CATEGORIE_ATELIERS : c)),
    group_id: group && GROUP_ID_PATTERN.test(group) ? group : null,
    channel_id: channel && CHANNEL_ID_PATTERN.test(channel) ? channel : null,
    products_enabled: bool(o.products_enabled, DEFAULT_DRIP_CONFIG.products_enabled),
    product_hours: normalizeHours(o.product_hours, DEFAULT_PRODUCT_HOURS),
    products_channels: normalizeChannels(o.products_channels),
    per_category: int(o.per_category, DEFAULT_DRIP_CONFIG.per_category, 1, DRIP_MAX_PER_CATEGORY),
    per_hour_other: int(o.per_hour_other, DEFAULT_DRIP_CONFIG.per_hour_other, 1, DRIP_MAX_PER_CATEGORY),
    per_channel: perChannel,
    cursor: int(o.cursor, 0, 0, 1_000_000),
    last_run_at: isoOrNull(o.last_run_at),
    last_item_id: str(o.last_item_id, 120),
    announcements_enabled: bool(o.announcements_enabled, DEFAULT_DRIP_CONFIG.announcements_enabled),
    media_hours: normalizeHours(o.media_hours, DEFAULT_MEDIA_HOURS),
    media_scope: o.media_scope === 'all' || o.media_scope === 'selected' ? o.media_scope : mediaIds.length ? 'selected' : 'all',
    media_ids: mediaIds,
    media_cursor: int(o.media_cursor, 0, 0, 1_000_000),
    media_batch: int(o.media_batch, 0, 0, MAX_MEDIA_ITEMS),
    announce_channels: normalizeChannels(o.announce_channels),
    announce_posts: { facebook: bool(posts.facebook, true), instagram: bool(posts.instagram, true) },
    media_last_run_at: isoOrNull(o.media_last_run_at),
    media_last_item_id: str(o.media_last_item_id, 120),
  }
}

// ---------- Rythmes ----------

export function productsFor(cfg: DripConfig, channel: DripChannel): number {
  if (channel === 'group') return cfg.per_category
  return cfg.per_channel[channel] ?? cfg.per_hour_other
}
export const facebookPostsFor = (cfg: DripConfig) => cfg.per_channel.facebook_posts ?? 1
export const instagramPostsFor = (cfg: DripConfig) => cfg.per_channel.instagram_posts ?? 1
export function maxProductsPerHour(cfg: DripConfig): number {
  return Math.max(cfg.per_category, cfg.per_hour_other, ...Object.values(cfg.per_channel).map((n) => n ?? 0))
}

// ---------- Heure locale et verrou ----------

function parts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('fr-FR', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false })
  const map: Record<string, string> = {}
  for (const p of fmt.formatToParts(date)) map[p.type] = p.value
  // PIÈGE : certains moteurs rendent minuit « 24 ».
  return { day: `${map.year}-${map.month}-${map.day}`, hour: Number(map.hour) % 24 }
}
const tz = () => getAppConfig().country.timezone
export const localHour = (d: Date, timeZone = tz()) => parts(d, timeZone).hour
export function localHourKey(d: Date, timeZone = tz()): string {
  const p = parts(d, timeZone)
  return `${p.day}-${String(p.hour).padStart(2, '0')}`
}
export function alreadyRanThisHour(lastRunAt: string | null, now: Date, timeZone = tz()): boolean {
  if (!lastRunAt) return false
  const last = new Date(lastRunAt)
  if (Number.isNaN(last.getTime())) return false
  return localHourKey(last, timeZone) === localHourKey(now, timeZone)
}

// ---------- Offres par catégorie ----------

/** Offre diffusable : adresse publique et absolue de la couverture, calculée par le serveur. */
export interface DiffusionOffer extends Offer {
  coverUrl: string | null
}

export interface OfferCategory {
  name: string
  offers: DiffusionOffer[]
}

const CATEGORIE_ATELIERS = 'Ateliers métier'

const GROUP_CATEGORY: Record<Exclude<OfferGroup, 'formation'>, string> = {
  metier: CATEGORIE_ATELIERS,
  evenement: 'Événements',
}
const GROUP_RANK: Record<OfferGroup, number> = { formation: 0, metier: 1, evenement: 2 }

/** Catégorie d'une offre : rubrique de la formation, sinon sa collection. */
export function offerCategory(offer: Pick<Offer, 'group' | 'category'>): string {
  if (offer.group !== 'formation') return GROUP_CATEGORY[offer.group]
  return offer.category?.trim() || 'Formations en ligne'
}

/**
 * Catégories publiables (au moins une offre avec couverture publique), dans l'ordre du
 * catalogue : rubriques de formations, puis ateliers métier, puis Événements.
 */
export function publishableCategories(offers: DiffusionOffer[], selected: string[] = []): OfferCategory[] {
  const wanted = new Set(selected.map((c) => c.toLowerCase()))
  const byName = new Map<string, OfferCategory & { rank: number; order: number }>()
  for (const offer of offers) {
    if (!offer.coverUrl) continue
    const name = offerCategory(offer)
    if (wanted.size && !wanted.has(name.toLowerCase())) continue
    const cat = byName.get(name) ?? { name, offers: [], rank: GROUP_RANK[offer.group], order: byName.size }
    cat.offers.push(offer)
    byName.set(name, cat)
  }
  return [...byName.values()].sort((a, b) => a.rank - b.rank || a.order - b.order).map(({ name, offers: list }) => ({ name, offers: list }))
}

export function pickIndex(cursor: number, total: number): number {
  if (total <= 0) return -1
  return ((cursor % total) + total) % total
}

/**
 * Fenêtre d'offres d'une catégorie : à chaque tour complet de la boucle des catégories,
 * elle avance de `size` offres, avec enroulement. Toutes les offres finissent par passer.
 */
export function offerWindow<T>(list: T[], cursor: number, totalCategories: number, size: number): T[] {
  if (!list.length || size <= 0) return []
  const lap = totalCategories > 0 ? Math.floor(Math.max(0, cursor) / totalCategories) : 0
  const start = (lap * size) % list.length
  return Array.from({ length: Math.min(size, list.length) }, (_, i) => list[(start + i) % list.length])
}

/** WhatsApp accepte *gras* et _italique_ ; Facebook et Instagram non. */
export function stripMarkup(text: string): string {
  return text.replace(/[*_]/g, '')
}

/** Lien suivi : la source et la campagne sont lisibles dans les statistiques du site. */
export function trackedLink(url: string, source: DripChannel | 'media', slot: number): string {
  try {
    const u = new URL(url)
    u.searchParams.set('utm_source', source)
    u.searchParams.set('utm_medium', 'diffusion')
    u.searchParams.set('utm_campaign', `diffusion-${slot}`)
    return u.toString()
  } catch {
    return url
  }
}

/** Légende réseaux : mise en forme retirée du texte, jamais du lien (il contient « utm_… »). */
export function socialCaption(caption: string): string {
  const at = caption.lastIndexOf('👉')
  return at < 0 ? stripMarkup(caption) : `${stripMarkup(caption.slice(0, at))}${caption.slice(at)}`
}

export interface PlannedOffer {
  id: string
  title: string
  imageUrl: string
  /** Légende WhatsApp (lien suivi en source « group » ; le moteur la réécrit par canal). */
  caption: string
  /** Légende Facebook / Instagram, sans mise en forme. */
  social: string
  url: string
}

export interface DripPlan {
  index: number
  total: number
  itemId: string
  category: string
  header: string
  products: PlannedOffer[]
}

/** Remplace la source d'un lien suivi (group → status, channel, facebook, instagram). */
export function withSource(text: string, source: DripChannel): string {
  return text.replace(/utm_source=[a-z]+/g, `utm_source=${source}`)
}

/**
 * Plan du prochain créneau « offres » : catégorie choisie par le curseur, en-tête,
 * puis `maxProductsPerHour` offres (chaque canal en prend sa part par `slice`).
 */
export function buildDripPlan(categories: OfferCategory[], cfg: DripConfig, slot: number): DripPlan | null {
  const index = pickIndex(cfg.cursor, categories.length)
  if (index < 0) return null
  const cat = categories[index]
  const { brand } = getAppConfig()
  const count = cat.offers.length
  const header = [
    `🎓 *${cat.name}*`,
    `_${count} offre${count > 1 ? 's' : ''} au catalogue ${brand.name}_`,
    `Toutes nos formations : ${trackedLink(brand.siteUrl, 'group', slot)}`,
  ].join('\n\n')
  const picked = offerWindow(cat.offers, cfg.cursor, categories.length, maxProductsPerHour(cfg))
  return {
    index,
    total: categories.length,
    itemId: cat.name,
    category: cat.name,
    header,
    products: picked.map((offer) => {
      const url = trackedLink(offer.url, 'group', slot)
      const caption = offerCard({ ...offer, url })
      return {
        id: offer.key,
        title: offer.title,
        imageUrl: offer.coverUrl as string,
        caption,
        social: withSource(socialCaption(caption), 'facebook'),
        url,
      }
    }),
  }
}

// ---------- Médiathèque ----------

/** Annonce de la médiathèque : un fichier de wa_media_library, avec sa légende de diffusion. */
export interface MediaItem {
  /** Identifiant du fichier dans wa_media_library. */
  id: string
  kind: 'image' | 'video'
  title: string
  caption: string
  active: boolean
  created_at: string
}

export function normalizeMedia(raw: unknown): MediaItem[] {
  if (!Array.isArray(raw)) return []
  const out: MediaItem[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    const o = obj(r)
    const id = typeof o.id === 'string' && UUID_RE.test(o.id) ? o.id.toLowerCase() : null
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      kind: o.kind === 'video' ? 'video' : 'image',
      title: (typeof o.title === 'string' ? o.title.trim() : '').slice(0, 80),
      caption: (typeof o.caption === 'string' ? o.caption.trim() : '').slice(0, MEDIA_CAPTION_MAX),
      active: bool(o.active, true),
      created_at: isoOrNull(o.created_at) ?? new Date(0).toISOString(),
    })
  }
  return out.slice(0, MAX_MEDIA_ITEMS)
}

export function campaignMedia(items: MediaItem[], cfg: DripConfig): MediaItem[] {
  const active = items.filter((m) => m.active)
  if (cfg.media_scope === 'all') return active
  const wanted = new Set(cfg.media_ids)
  return active.filter((m) => wanted.has(m.id))
}

export interface MediaPlan {
  index: number
  total: number
  item: MediaItem
  caption: string
}

/** Légende finale : légende du média, rappel de la marque, lien — parties absentes omises. */
export function finalCaption(item: Pick<MediaItem, 'caption'>, link: string): string {
  const tagline = `🎓 ${getAppConfig().brand.name} : formations en ligne et événements.`
  return [item.caption.trim(), tagline, link ? `👉 ${link}` : ''].filter(Boolean).join('\n\n')
}

export function buildMediaBatch(items: MediaItem[], cfg: DripConfig, slot: number): MediaPlan[] {
  const pool = campaignMedia(items, cfg)
  if (!pool.length) return []
  const link = trackedLink(getAppConfig().brand.siteUrl, 'media', slot)
  const plan = (index: number) => ({ index, total: pool.length, item: pool[index], caption: finalCaption(pool[index], link) })
  if (!cfg.media_batch || cfg.media_batch >= pool.length) return pool.map((_, index) => plan(index))
  const start = pickIndex(cfg.media_cursor, pool.length)
  return Array.from({ length: cfg.media_batch }, (_, i) => plan((start + i) % pool.length))
}

/** Nombre d'annonces de la médiathèque publiées à chaque créneau. */
export function announcementsPerSlot(items: MediaItem[], cfg: DripConfig): number {
  const pool = campaignMedia(items, cfg).length
  if (!pool) return 0
  return !cfg.media_batch || cfg.media_batch >= pool ? pool : cfg.media_batch
}

// ---------- Volume quotidien ----------

export function dailyVolume(cfg: DripConfig, perSlotAnnouncements: number): Record<DripChannel, number> {
  const out: Record<DripChannel, number> = { group: 0, status: 0, channel: 0, facebook: 0, instagram: 0 }
  if (cfg.enabled && cfg.products_enabled) {
    const n = cfg.product_hours.length
    const ch = cfg.products_channels
    // En-tête + offres dans le groupe et la chaîne.
    if (ch.group) out.group += n * (cfg.per_category + 1)
    if (ch.status) out.status += n * productsFor(cfg, 'status')
    if (ch.channel) out.channel += n * (productsFor(cfg, 'channel') + 1)
    if (ch.facebook) {
      const s = productsFor(cfg, 'facebook')
      out.facebook += n * (s + Math.min(s, facebookPostsFor(cfg)))
    }
    if (ch.instagram) {
      const s = productsFor(cfg, 'instagram')
      out.instagram += n * (s + Math.min(s, instagramPostsFor(cfg)))
    }
  }
  if (cfg.enabled && cfg.announcements_enabled && perSlotAnnouncements > 0) {
    const per = cfg.media_hours.length * perSlotAnnouncements
    const ch = cfg.announce_channels
    if (ch.group) out.group += per
    if (ch.status) out.status += per
    if (ch.channel) out.channel += per
    if (ch.facebook) out.facebook += per * (cfg.announce_posts.facebook ? 2 : 1)
    if (ch.instagram) out.instagram += per * (cfg.announce_posts.instagram ? 2 : 1)
  }
  return out
}

// ---------- Bilan ----------

export interface ChannelReport {
  sent: number
  errors: string[]
  skipped?: 'disabled' | 'not_configured'
}
export type BroadcastReport = Record<DripChannel, ChannelReport> & { whatsapp_status?: string }

export function emptyReport(): BroadcastReport {
  return Object.fromEntries(DRIP_CHANNELS.map((c) => [c, { sent: 0, errors: [] }])) as unknown as BroadcastReport
}

export const CHANNEL_LABELS: Record<DripChannel, string> = {
  group: 'groupe',
  status: 'statut',
  channel: 'chaîne',
  facebook: 'facebook',
  instagram: 'instagram',
}

/** Une ligne pour le journal : « groupe 4 · statut 3 · chaîne ⚙︎ · facebook 2 (1 err.) ». */
export function summarizeReport(report: BroadcastReport): string {
  return DRIP_CHANNELS.filter((c) => report[c].skipped !== 'disabled')
    .map((c) => {
      const r = report[c]
      if (r.skipped === 'not_configured') return `${CHANNEL_LABELS[c]} ⚙︎`
      return `${CHANNEL_LABELS[c]} ${r.sent}${r.errors.length ? ` (${r.errors.length} err.)` : ''}`
    })
    .join(' · ')
}

/** Nom affiché d'une campagne. */
export function campaignTitle(cfg: DripConfig, slot: number, groupName?: string | null): string {
  return cfg.name || groupName || (cfg.categories.length ? cfg.categories.slice(0, 3).join(', ') : null) || `Campagne ${slot}`
}
