// ============================================
// Diffusion : validation d'une modification de campagne (pur)
// ============================================
// Chaque refus rend une phrase en clair pour l'équipe (§6 du prompt d'origine).

import {
  campaignTitle,
  CHANNEL_ID_PATTERN,
  DRIP_MAX_PER_CATEGORY,
  GROUP_ID_PATTERN,
  mergeChannels,
  normalizeDripConfig,
  normalizeHours,
  PER_CHANNEL_KEYS,
  type DripConfig,
  type PerChannelKey,
} from './rules'

type Obj = Record<string, unknown>

export interface PatchContext {
  /** Les autres campagnes (un groupe = une campagne). */
  others: { slot: number; config: DripConfig }[]
  groupName?: (id: string) => string | null
}

/**
 * Valide et applique une modification envoyée par l'onglet. Renvoie la configuration
 * normalisée, ou un message en clair si elle est refusée.
 *
 * @example
 * applyPatch(cfg, { per_category: 9 }, { others: [] }) // 'per_category entre 1 et 5'
 */
export function applyPatch(current: DripConfig, body: Obj, ctx: PatchContext): DripConfig | string {
  const next: DripConfig = { ...current }
  if ('group_id' in body) {
    const g = body.group_id
    if (g === null || g === '') next.group_id = null
    else if (typeof g !== 'string' || !GROUP_ID_PATTERN.test(g)) return 'group_id invalide (attendu : …@g.us)'
    else {
      const taken = ctx.others.find((o) => o.config.group_id === g)
      if (taken) return `Ce groupe a déjà sa campagne (${campaignTitle(taken.config, taken.slot, ctx.groupName?.(g))}).`
      next.group_id = g
    }
  }
  if ('channel_id' in body) {
    const c = body.channel_id
    if (c === null || c === '') next.channel_id = null
    else if (typeof c !== 'string' || !CHANNEL_ID_PATTERN.test(c)) return 'channel_id invalide (attendu : …@newsletter)'
    else next.channel_id = c
  }
  for (const k of ['per_category', 'per_hour_other'] as const) {
    if (!(k in body)) continue
    const n = Number(body[k])
    if (!Number.isInteger(n) || n < 1 || n > DRIP_MAX_PER_CATEGORY) return `${k} entre 1 et ${DRIP_MAX_PER_CATEGORY}`
    next[k] = n
  }
  if (body.per_channel && typeof body.per_channel === 'object') {
    const pc = { ...next.per_channel }
    for (const [k, v] of Object.entries(body.per_channel as Obj)) {
      if (!(PER_CHANNEL_KEYS as readonly string[]).includes(k)) continue
      const key = k as PerChannelKey
      if (v === null) {
        // Retombe sur per_hour_other.
        delete pc[key]
        continue
      }
      const min = k.endsWith('_posts') ? 0 : 1
      const n = Number(v)
      if (!Number.isInteger(n) || n < min || n > DRIP_MAX_PER_CATEGORY) return `per_channel.${k} entre ${min} et ${DRIP_MAX_PER_CATEGORY}`
      pc[key] = n
    }
    next.per_channel = pc
  }
  for (const k of ['cursor', 'media_cursor', 'media_batch'] as const) {
    if (!(k in body)) continue
    const n = Number(body[k])
    if (!Number.isInteger(n) || n < 0) return `${k} invalide`
    next[k] = n
  }
  // Repositionner un curseur lève le verrou du flux : reprise au prochain créneau, sans doublon.
  if ('cursor' in body) next.last_run_at = null
  if ('media_cursor' in body) next.media_last_run_at = null
  if ('categories' in body) {
    next.categories = normalizeDripConfig({ categories: body.categories }).categories
    // Changer de catégories remet la boucle à zéro.
    if (next.categories.join('|') !== current.categories.join('|')) {
      next.cursor = 0
      next.last_run_at = null
    }
  }
  if ('name' in body) next.name = normalizeDripConfig({ name: body.name }).name
  for (const k of ['enabled', 'products_enabled', 'announcements_enabled'] as const) {
    if (typeof body[k] === 'boolean') next[k] = body[k]
  }
  if ('product_hours' in body) next.product_hours = normalizeHours(body.product_hours, current.product_hours)
  if ('media_hours' in body) next.media_hours = normalizeHours(body.media_hours, current.media_hours)
  if ('products_channels' in body) next.products_channels = mergeChannels(current.products_channels, body.products_channels)
  if ('announce_channels' in body) next.announce_channels = mergeChannels(current.announce_channels, body.announce_channels)
  if (body.announce_posts && typeof body.announce_posts === 'object') {
    const p = body.announce_posts as Obj
    next.announce_posts = {
      facebook: typeof p.facebook === 'boolean' ? p.facebook : current.announce_posts.facebook,
      instagram: typeof p.instagram === 'boolean' ? p.instagram : current.announce_posts.instagram,
    }
  }
  if (body.media_scope === 'all' || body.media_scope === 'selected') next.media_scope = body.media_scope
  if (Array.isArray(body.media_ids)) next.media_ids = body.media_ids.filter((m): m is string => typeof m === 'string')
  return normalizeDripConfig(next)
}
