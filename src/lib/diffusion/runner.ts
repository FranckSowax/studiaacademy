// ============================================
// Diffusion : moteur d'exécution (serveur uniquement)
// ============================================
// Lecture / écriture des campagnes, plan, verrou atomique, envoi par canal, alerte et
// journal. Un seul chemin d'exécution pour la tâche planifiée et le bouton « Publier ».

import type { SupabaseClient } from '@supabase/supabase-js'
import { getAppConfig } from '@/lib/config/app-config'
import { sendEmail } from '@/lib/email/send'
import { LIBRARY_BUCKET, WHATSAPP_MAX_BYTES } from '@/lib/inbox/library'
import { coverUrlAllowed, loadOffers } from '@/lib/inbox/offers'
import {
  fbPost,
  fbStory,
  igPost,
  igStory,
  waSendMedia,
  waSendStatus,
  waSendText,
  whatsappDownMessage,
  whatsappHealth,
  type SendResult,
} from './channels'
import {
  alreadyRanThisHour,
  buildDripPlan,
  buildMediaBatch,
  dripRitual,
  dripSettingKey,
  emptyReport,
  facebookPostsFor,
  instagramPostsFor,
  localHour,
  MAX_DRIP_SLOTS,
  MEDIA_KEY,
  normalizeDripConfig,
  normalizeMedia,
  productsFor,
  publishableCategories,
  socialCaption,
  summarizeReport,
  withSource,
  type BroadcastReport,
  type DiffusionOffer,
  type DripChannel,
  type DripConfig,
  type DripFlux,
  type MediaItem,
} from './rules'

export type Client = SupabaseClient

/** Pause entre deux messages WhatsApp : c'est elle qui évite le bannissement. Ne pas raccourcir. */
const WA_PAUSE_MS = 1500
/** Pause entre deux annonces de la médiathèque d'un même créneau. */
const MEDIA_PAUSE_MS = 4000
/** Durée des liens signés de la médiathèque : le temps que WAHA et Meta téléchargent. */
const SIGNED_URL_SECONDS = 3600
const ALERT_EVERY_MS = 3 * 3_600_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ---------------- Stockage ----------------

/** Le journal existe-t-il ? (migration 20261220120000_diffusion_journal.sql appliquée) */
export async function diffusionInstalled(client: Client): Promise<boolean> {
  const { error } = await client.from('playbook_log').select('id').limit(1)
  return !error
}

export async function readCampaign(client: Client, slot: number): Promise<DripConfig | null> {
  const { data } = await client.from('wa_settings').select('value').eq('key', dripSettingKey(slot)).maybeSingle()
  return data ? normalizeDripConfig(data.value) : null
}

export async function listCampaigns(client: Client): Promise<{ slot: number; config: DripConfig }[]> {
  const keys = Array.from({ length: MAX_DRIP_SLOTS }, (_, i) => dripSettingKey(i + 1))
  const { data } = await client.from('wa_settings').select('key, value').in('key', keys)
  return (data ?? [])
    .map((row) => ({ slot: Number(String(row.key).split(':')[1]), config: normalizeDripConfig(row.value) }))
    .filter((c) => Number.isInteger(c.slot))
    .sort((a, b) => a.slot - b.slot)
}

export async function saveCampaign(client: Client, slot: number, config: DripConfig): Promise<string | null> {
  const { error } = await client
    .from('wa_settings')
    .upsert({ key: dripSettingKey(slot), value: normalizeDripConfig(config), updated_at: new Date().toISOString() })
  return error ? error.message : null
}

/** Supprime la campagne (config, curseurs, verrous). Le journal est conservé. */
export async function deleteCampaign(client: Client, slot: number): Promise<void> {
  await client.from('wa_settings').delete().eq('key', dripSettingKey(slot))
}

export async function readMedia(client: Client): Promise<MediaItem[]> {
  const { data } = await client.from('wa_settings').select('value').eq('key', MEDIA_KEY).maybeSingle()
  return normalizeMedia(data?.value)
}

export async function saveMedia(client: Client, items: MediaItem[]): Promise<string | null> {
  const { error } = await client.from('wa_settings').upsert({ key: MEDIA_KEY, value: normalizeMedia(items), updated_at: new Date().toISOString() })
  return error ? error.message : null
}

export async function journal(client: Client, slot: number, note: string, actor: string): Promise<void> {
  await client.from('playbook_log').insert({ ritual: dripRitual(slot), note: note.slice(0, 500), done_by: actor.slice(0, 120) })
}

export async function recentJournal(client: Client, slot: number, limit = 24): Promise<{ note: string | null; done_by: string | null; done_at: string }[]> {
  const { data } = await client
    .from('playbook_log')
    .select('note, done_by, done_at')
    .eq('ritual', dripRitual(slot))
    .order('done_at', { ascending: false })
    .limit(limit)
  return data ?? []
}

// ---------------- Offres et médias publiables ----------------

/**
 * Offres de la messagerie avec l'adresse publique et absolue de leur couverture.
 * PIÈGE : WAHA et Meta téléchargent l'image eux-mêmes ; seule une adresse publique fonctionne.
 */
export async function loadDiffusionOffers(): Promise<DiffusionOffer[]> {
  return (await loadOffers()).map((offer) => ({ ...offer, coverUrl: coverUrlAllowed(offer.cover) }))
}

/** Liens signés (1 h) des fichiers de la médiathèque : publics le temps de l'envoi. */
export async function signMediaUrls(client: Client, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!ids.length) return out
  const { data: rows } = await client.from('wa_media_library').select('id, storage_path').in('id', ids)
  for (const row of rows ?? []) {
    const { data } = await client.storage.from(LIBRARY_BUCKET).createSignedUrl(String(row.storage_path), SIGNED_URL_SECONDS)
    if (data?.signedUrl) out.set(String(row.id), data.signedUrl)
  }
  return out
}

/** Taille connue de chaque fichier de la médiathèque (absente si inconnue). */
export async function mediaSizes(client: Client, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!ids.length) return out
  const { data: rows } = await client.from('wa_media_library').select('id, size_bytes').in('id', ids)
  for (const row of rows ?? []) if (typeof row.size_bytes === 'number') out.set(String(row.id), row.size_bytes)
  return out
}

// ---------------- Verrou atomique ----------------

/**
 * PIÈGE CAPITAL : le verrou se prend AVANT l'envoi, par une mise à jour conditionnelle sur
 * l'ancienne valeur. Deux déclenchements simultanés : un seul gagne, l'autre ne publie rien.
 * Chaque flux a son verrou : les annonces ne bloquent jamais les offres.
 */
export async function claimFlux(client: Client, flux: DripFlux, slot: number, seen: string | null, now: Date, itemId: string, step = 1): Promise<boolean> {
  const key = dripSettingKey(slot)
  const path = flux === 'products' ? 'last_run_at' : 'media_last_run_at'
  const { data: row } = await client.from('wa_settings').select('value').eq('key', key).maybeSingle()
  if (!row) return false
  const current = (row.value as Record<string, unknown> | null)?.[path]
  if ((typeof current === 'string' ? current : null) !== seen) return false
  // L'autre flux a pu bouger entre-temps : on repart de la valeur relue.
  const fresh = normalizeDripConfig(row.value)
  const next: DripConfig =
    flux === 'products'
      ? { ...fresh, cursor: fresh.cursor + 1, last_run_at: now.toISOString(), last_item_id: itemId }
      : { ...fresh, media_cursor: fresh.media_cursor + step, media_last_run_at: now.toISOString(), media_last_item_id: itemId }
  let q = client.from('wa_settings').update({ value: next, updated_at: now.toISOString() }).eq('key', key)
  q = seen ? q.filter(`value->>${path}`, 'eq', seen) : q.is(`value->>${path}`, null)
  const { data, error } = await q.select('key')
  return !error && (data ?? []).length === 1
}

// ---------------- Diffusion ----------------

interface Ctx {
  report: BroadcastReport
  waOk: boolean
}

function record(ctx: Ctx, channel: DripChannel, r: SendResult, label?: string) {
  const rep = ctx.report[channel]
  if (r.ok) rep.sent++
  else if (r.skipped === 'not_configured') rep.skipped = 'not_configured'
  else if (r.error) {
    rep.errors.push(label ? `${label} : ${r.error}` : r.error)
    // WHY: le journal ne garde que des compteurs ; le détail sert au diagnostic dans les logs Railway.
    console.warn(`[diffusion] ${channel}${label ? ` (${label})` : ''} : ${r.error}`)
  }
}

async function waStep(ctx: Ctx, channel: 'group' | 'status' | 'channel', send: () => Promise<SendResult>, label?: string) {
  if (!ctx.waOk) return
  record(ctx, channel, await send(), label)
  await sleep(WA_PAUSE_MS)
}

let lastAlertAt = 0
/** Alerte e-mail aux admins actifs (WhatsApp étant le canal en panne). Au plus une toutes les 3 h. */
async function alertAdmins(client: Client, text: string): Promise<void> {
  if (Date.now() - lastAlertAt < ALERT_EVERY_MS) return
  const { data } = await client.from('collaborators').select('email').eq('role', 'admin').eq('is_active', true).not('email', 'is', null)
  const { brand } = getAppConfig()
  let sent = false
  for (const row of data ?? []) {
    const to = typeof row.email === 'string' ? row.email : null
    if (to && (await sendEmail({ to, subject: `${brand.name} — diffusion WhatsApp interrompue`, text }))) sent = true
  }
  if (sent) lastAlertAt = Date.now()
}

export interface RunOptions {
  /** « cron » ou le nom de la personne qui publie (journal). */
  actor: string
  slot: number
  flux: DripFlux
  dry?: boolean
  force?: boolean
  /** false = test : publie sans avancer le curseur ni poser le verrou. */
  advance?: boolean
}

export type RunSkip =
  | 'not_installed'
  | 'missing'
  | 'disabled'
  | 'no_channel'
  | 'not_scheduled'
  | 'already_sent_this_hour'
  | 'no_publishable_category'
  | 'no_media'
  | 'failed'

export type RunResult = { skipped: RunSkip } | { dry: true; plan: unknown } | { sent: true; summary: string; report: BroadcastReport }

async function checkWhatsApp(client: Client, ctx: Ctx, cfg: DripConfig, needsWa: boolean, what: string, slot: number) {
  const health = await whatsappHealth()
  ctx.waOk = health.ok
  ctx.report.whatsapp_status = health.status
  if (needsWa && !health.ok) {
    const why = whatsappDownMessage(health.status)
    for (const c of ['group', 'status', 'channel'] as const) if (!ctx.report[c].skipped) ctx.report[c].errors.push(why)
    await alertAdmins(client, `${why}\n\nCampagne ${slot}${cfg.name ? ` (${cfg.name})` : ''} : ${what} ne sont pas parties sur WhatsApp.`)
  }
}

export async function runFlux(client: Client, opts: RunOptions, now = new Date()): Promise<RunResult> {
  const cfg = await readCampaign(client, opts.slot)
  if (!cfg) return { skipped: 'missing' }
  const products = opts.flux === 'products'
  if (!cfg.enabled || !(products ? cfg.products_enabled : cfg.announcements_enabled)) return { skipped: 'disabled' }
  const channels = products ? cfg.products_channels : cfg.announce_channels
  if (!Object.values(channels).some(Boolean)) return { skipped: 'no_channel' }
  const hours = products ? cfg.product_hours : cfg.media_hours
  if (!opts.force && !hours.includes(localHour(now))) return { skipped: 'not_scheduled' }
  const lockValue = products ? cfg.last_run_at : cfg.media_last_run_at
  if (!opts.force && alreadyRanThisHour(lockValue, now)) return { skipped: 'already_sent_this_hour' }

  const ctx: Ctx = { report: emptyReport(), waOk: false }
  for (const c of ['group', 'status', 'channel', 'facebook', 'instagram'] as const) if (!channels[c]) ctx.report[c].skipped = 'disabled'
  if (channels.group && !cfg.group_id) ctx.report.group.skipped = 'not_configured'
  if (channels.channel && !cfg.channel_id) ctx.report.channel.skipped = 'not_configured'
  const needsWa = !!((channels.group && cfg.group_id) || channels.status || (channels.channel && cfg.channel_id))

  if (products) {
    const plan = buildDripPlan(publishableCategories(await loadDiffusionOffers(), cfg.categories), cfg, opts.slot)
    if (!plan) return { skipped: 'no_publishable_category' }
    if (opts.dry) return { dry: true, plan }
    if (opts.advance !== false && !(await claimFlux(client, 'products', opts.slot, lockValue, now, plan.itemId))) {
      return { skipped: 'already_sent_this_hour' }
    }
    await checkWhatsApp(client, ctx, cfg, needsWa, `les offres « ${plan.category} »`, opts.slot)

    for (const target of ['group', 'channel'] as const) {
      const chatId = target === 'group' ? cfg.group_id : cfg.channel_id
      if (!channels[target] || !chatId) continue
      await waStep(ctx, target, () => waSendText(chatId, withSource(plan.header, target)), 'en-tête')
      for (const p of plan.products.slice(0, productsFor(cfg, target))) {
        await waStep(ctx, target, () => waSendMedia(chatId, p.imageUrl, 'image', withSource(p.caption, target)))
      }
    }
    if (channels.status) {
      for (const p of plan.products.slice(0, productsFor(cfg, 'status'))) {
        await waStep(ctx, 'status', () => waSendStatus(p.imageUrl, 'image', withSource(p.caption, 'status')))
      }
    }
    if (channels.facebook) {
      const picked = plan.products.slice(0, productsFor(cfg, 'facebook'))
      for (const p of picked) record(ctx, 'facebook', await fbStory(p.imageUrl, 'image'), 'story')
      for (const p of picked.slice(0, facebookPostsFor(cfg))) record(ctx, 'facebook', await fbPost(p.imageUrl, 'image', p.social), 'publication')
    }
    if (channels.instagram) {
      const picked = plan.products.slice(0, productsFor(cfg, 'instagram'))
      for (const p of picked) record(ctx, 'instagram', await igStory(p.imageUrl, 'image'), 'story')
      for (const p of picked.slice(0, instagramPostsFor(cfg))) {
        record(ctx, 'instagram', await igPost(p.imageUrl, 'image', withSource(p.social, 'instagram')), 'publication')
      }
    }
    const summary = `🎓 ${plan.category} (${plan.index + 1}/${plan.total}) · ${summarizeReport(ctx.report)}`
    await journal(client, opts.slot, summary, opts.actor)
    return { sent: true, summary, report: ctx.report }
  }

  // Flux « médiathèque »
  const batch = buildMediaBatch(await readMedia(client), cfg, opts.slot)
  if (!batch.length) return { skipped: 'no_media' }
  if (opts.dry) return { dry: true, plan: batch }
  if (opts.advance !== false && !(await claimFlux(client, 'announcements', opts.slot, lockValue, now, batch[0].item.id, batch.length))) {
    return { skipped: 'already_sent_this_hour' }
  }
  await checkWhatsApp(client, ctx, cfg, needsWa, 'les annonces de la médiathèque', opts.slot)
  const urls = await signMediaUrls(client, batch.map((m) => m.item.id))
  const sizes = await mediaSizes(client, batch.map((m) => m.item.id))
  const networks = channels.facebook || channels.instagram
  let bigVideos = 0
  for (const [i, m] of batch.entries()) {
    // WhatsApp tombé et aucun réseau coché : inutile d'enchaîner les échecs.
    if (!ctx.waOk && !networks) break
    const url = urls.get(m.item.id)
    if (!url) {
      ctx.report.group.errors.push(`« ${m.item.title || 'annonce'} » : fichier introuvable dans la médiathèque`)
      continue
    }
    const kind = m.item.kind
    // WhatsApp refuse les fichiers de plus de 16 Mo : une telle vidéo ne part que sur Facebook et Instagram,
    // sans compter d'erreur (le journal le signale).
    const waAllowed = !(kind === 'video' && (sizes.get(m.item.id) ?? 0) > WHATSAPP_MAX_BYTES)
    if (!waAllowed) bigVideos++
    if (waAllowed) {
      for (const target of ['group', 'channel'] as const) {
        const chatId = target === 'group' ? cfg.group_id : cfg.channel_id
        if (channels[target] && chatId) await waStep(ctx, target, () => waSendMedia(chatId, url, kind, withSource(m.caption, target)))
      }
      if (channels.status) await waStep(ctx, 'status', () => waSendStatus(url, kind, withSource(m.caption, 'status')))
    }
    const social = socialCaption(m.caption)
    if (channels.facebook) {
      record(ctx, 'facebook', await fbStory(url, kind), 'story')
      if (cfg.announce_posts.facebook) record(ctx, 'facebook', await fbPost(url, kind, withSource(social, 'facebook')), 'publication')
    }
    if (channels.instagram) {
      record(ctx, 'instagram', await igStory(url, kind), 'story')
      if (cfg.announce_posts.instagram) record(ctx, 'instagram', await igPost(url, kind, withSource(social, 'instagram')), 'publication')
    }
    if (i < batch.length - 1) await sleep(MEDIA_PAUSE_MS)
  }
  const big = bigVideos ? ` · ${bigVideos} vidéo${bigVideos > 1 ? 's' : ''} de plus de 16 Mo : Facebook et Instagram seulement` : ''
  const summary = `🎬 ${batch.length} annonce${batch.length > 1 ? 's' : ''} · ${summarizeReport(ctx.report)}${big}`
  await journal(client, opts.slot, summary, opts.actor)
  return { sent: true, summary, report: ctx.report }
}

/** Toutes les campagnes, l'une après l'autre (jamais en parallèle), les deux flux. */
export async function runAllDrips(client: Client, opts: Omit<RunOptions, 'slot' | 'flux'> & { slot?: number }, now = new Date()) {
  const results: { slot: number; flux: DripFlux; result: RunResult }[] = []
  if (!(await diffusionInstalled(client))) return [{ slot: 0, flux: 'products' as DripFlux, result: { skipped: 'not_installed' as RunSkip } }]
  const campaigns = opts.slot ? [{ slot: opts.slot }] : await listCampaigns(client)
  for (const { slot } of campaigns) {
    for (const flux of ['products', 'announcements'] as const) {
      try {
        results.push({ slot, flux, result: await runFlux(client, { ...opts, slot, flux }, now) })
      } catch (error) {
        const message = error instanceof Error ? error.message : 'erreur'
        await journal(client, slot, `⚠️ Échec de la diffusion (${flux}) : ${message.slice(0, 200)}`, opts.actor).catch(() => undefined)
        results.push({ slot, flux, result: { skipped: 'failed' } })
      }
    }
  }
  return results
}
