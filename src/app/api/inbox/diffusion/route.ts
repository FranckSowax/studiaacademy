import { NextRequest, NextResponse } from 'next/server'
import { listWhatsAppChannels, listWhatsAppGroups, metaFacebookConfigured, metaInstagramConfigured, whatsappDownMessage, whatsappHealth, type WaGroup } from '@/lib/diffusion/channels'
import { applyPatch } from '@/lib/diffusion/patch'
import {
  announcementsPerSlot,
  buildDripPlan,
  buildMediaBatch,
  campaignTitle,
  dailyVolume,
  DEFAULT_DRIP_CONFIG,
  DRIP_CHANNELS,
  nextFreeDripSlot,
  parseDripSlot,
  publishableCategories,
  type DripChannel,
  type DripConfig,
} from '@/lib/diffusion/rules'
import { deleteCampaign, diffusionInstalled, listCampaigns, loadDiffusionOffers, readCampaign, readMedia, recentJournal, saveCampaign } from '@/lib/diffusion/runner'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { createAdminClient } from '@/lib/supabase/admin'

// Onglet Diffusion (équipe de la messagerie : agents et admins) : lecture, enregistrement
// et suppression des campagnes. Chaque méthode refait la vérification d'identité.

export const dynamic = 'force-dynamic'

const DENIED = { error: 'Accès refusé' }
const NOT_INSTALLED = {
  installed: false,
  error: 'Le journal de la diffusion n’existe pas encore : appliquez la migration 20261220120000_diffusion_journal.sql dans Supabase.',
}

// Dernière liste de groupes connue : servie quand WhatsApp ne répond pas, plutôt qu'un écran vide.
let groupsCache: WaGroup[] = []

export async function GET(request: NextRequest) {
  if (!(await getInboxIdentity())) return NextResponse.json(DENIED, { status: 403 })
  const admin = createAdminClient()
  if (!(await diffusionInstalled(admin))) return NextResponse.json(NOT_INSTALLED)

  const [campaigns, media, offers, health, groupsLive, channels] = await Promise.all([
    listCampaigns(admin),
    readMedia(admin),
    loadDiffusionOffers().catch(() => []),
    whatsappHealth(),
    listWhatsAppGroups(),
    listWhatsAppChannels(),
  ])
  if (groupsLive) groupsCache = groupsLive
  const groups = groupsLive ?? groupsCache
  const groupName = (id: string | null) => groups.find((g) => g.id === id)?.name ?? null

  const totals: Record<DripChannel, number> = { group: 0, status: 0, channel: 0, facebook: 0, instagram: 0 }
  const summaries = campaigns.map(({ slot, config }) => {
    const perSlot = announcementsPerSlot(media, config)
    const volume = dailyVolume(config, perSlot)
    for (const c of DRIP_CHANNELS) totals[c] += volume[c]
    return {
      slot,
      title: campaignTitle(config, slot, groupName(config.group_id)),
      enabled: config.enabled,
      group_name: groupName(config.group_id),
      categories: config.categories,
      products: { enabled: config.products_enabled, hours: config.product_hours },
      announcements: { enabled: config.announcements_enabled, hours: config.media_hours, per_slot: perSlot },
      extra_channels: DRIP_CHANNELS.filter((c) => c !== 'group' && (config.products_channels[c] || config.announce_channels[c])),
      last_run_at: [config.last_run_at, config.media_last_run_at].filter(Boolean).sort().pop() ?? null,
    }
  })

  const base = {
    installed: true,
    campaigns: summaries,
    totals,
    whatsapp: { ok: health.ok, status: health.status, message: health.ok ? null : whatsappDownMessage(health.status) },
    groups,
    groups_stale: !groupsLive && groups.length > 0,
    channels: channels ?? [],
    categories: publishableCategories(offers).map((c) => ({ name: c.name, count: c.offers.length })),
    media,
    ready: {
      group: health.ok,
      status: health.ok,
      channel: health.ok && (channels?.length ?? 0) > 0,
      facebook: metaFacebookConfigured(),
      instagram: metaInstagramConfigured(),
    },
    next_free_slot: nextFreeDripSlot(campaigns.map((c) => c.slot)),
  }
  const slotParam = request.nextUrl.searchParams.get('slot')
  if (!slotParam) return NextResponse.json(base)

  const slot = parseDripSlot(slotParam)
  const config = campaigns.find((c) => c.slot === slot)?.config ?? null
  if (!config) return NextResponse.json({ ...base, slot, config: null })
  const categories = publishableCategories(offers, config.categories)
  return NextResponse.json({
    ...base,
    slot,
    config,
    category_count: categories.length,
    next: buildDripPlan(categories, config, slot),
    next_batch: buildMediaBatch(media, config, slot),
    volume: dailyVolume(config, announcementsPerSlot(media, config)),
    recent: await recentJournal(admin, slot),
  })
}

/** Crée (`create: true`) ou modifie une campagne ; renvoie la configuration réellement stockée. */
export async function POST(request: NextRequest) {
  if (!(await getInboxIdentity())) return NextResponse.json(DENIED, { status: 403 })
  const admin = createAdminClient()
  if (!(await diffusionInstalled(admin))) return NextResponse.json(NOT_INSTALLED, { status: 409 })
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const campaigns = await listCampaigns(admin)

  let slot: number
  let current: DripConfig
  if (body.create === true) {
    const free = nextFreeDripSlot(campaigns.map((c) => c.slot))
    if (!free) return NextResponse.json({ error: 'Les 12 emplacements de campagne sont pris : supprimez-en une pour en créer une nouvelle.' }, { status: 409 })
    slot = free
    current = { ...DEFAULT_DRIP_CONFIG }
  } else {
    slot = parseDripSlot(body.slot)
    const found = campaigns.find((c) => c.slot === slot)?.config
    if (!found) return NextResponse.json({ error: 'Campagne introuvable.' }, { status: 404 })
    current = found
  }

  const groups = (await listWhatsAppGroups()) ?? groupsCache
  const next = applyPatch(current, body, {
    others: campaigns.filter((c) => c.slot !== slot),
    groupName: (id) => groups.find((g) => g.id === id)?.name ?? null,
  })
  if (typeof next === 'string') return NextResponse.json({ error: next }, { status: 400 })
  const error = await saveCampaign(admin, slot, next)
  if (error) {
    console.error('[diffusion] enregistrement impossible:', error)
    return NextResponse.json({ error: 'Enregistrement impossible. Réessayez dans un instant.' }, { status: 500 })
  }
  return NextResponse.json({ slot, config: await readCampaign(admin, slot) })
}

/** Supprime une campagne ; son journal est conservé. */
export async function DELETE(request: NextRequest) {
  if (!(await getInboxIdentity())) return NextResponse.json(DENIED, { status: 403 })
  const slot = parseDripSlot(request.nextUrl.searchParams.get('slot'))
  await deleteCampaign(createAdminClient(), slot)
  return NextResponse.json({ success: true, slot })
}
