import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { DEFAULT_DRIP_CONFIG, normalizeDripConfig, parseDripSlot, type MediaItem } from '@/lib/diffusion/rules'
import { diffusionInstalled, journal, listCampaigns, readCampaign, readMedia, saveCampaign, saveMedia } from '@/lib/diffusion/runner'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** GET /api/agent/marketing/campagnes — campagnes de diffusion existantes. */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const admin = createAdminClient()
  if (!(await diffusionInstalled(admin))) return json({ error: 'Diffusion non installée (migration 20261220120000_diffusion_journal.sql).' }, 503)
  return json({ campagnes: await listCampaigns(admin) })
}

/**
 * POST /api/agent/marketing/campagnes — { slot, config, activer_medias?: [ids] } : crée ou modifie une campagne
 * de la diffusion (même format que l'onglet Diffusion) et active les annonces données.
 * L'agent ne l'appelle qu'avec des médias de publications validées par Franck.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const admin = createAdminClient()
  if (!(await diffusionInstalled(admin))) return json({ error: 'Diffusion non installée.' }, 503)
  const corps = (await corpsJson(request)) as { slot?: unknown; config?: unknown; activer_medias?: unknown } | undefined
  if (!corps || typeof corps.config !== 'object' || corps.config === null) return json({ error: '« config » attendu.' }, 400)
  const slot = parseDripSlot(corps.slot)
  const actuelle = (await readCampaign(admin, slot)) ?? DEFAULT_DRIP_CONFIG
  const config = normalizeDripConfig({ ...actuelle, ...(corps.config as object) })
  const erreur = await saveCampaign(admin, slot, config)
  if (erreur) return json({ error: erreur }, 500)

  const ids = Array.isArray(corps.activer_medias) ? corps.activer_medias.filter((v): v is string => typeof v === 'string' && UUID_RE.test(v)) : []
  if (ids.length) {
    const medias = await readMedia(admin)
    const maj: MediaItem[] = medias.map((m) => (ids.includes(m.id) ? { ...m, active: true } : m))
    await saveMedia(admin, maj)
  }
  await journal(admin, slot, `Campagne ${config.enabled ? 'active' : 'en pause'} configurée par l'agent marketing`, 'Maya (agent marketing)')
  return json({ slot, config }, 201)
}
