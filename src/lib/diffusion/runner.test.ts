import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiffusionOffer, DripConfig } from './rules'
import { DEFAULT_DRIP_CONFIG } from './rules'

const channels = vi.hoisted(() => ({
  whatsappHealth: vi.fn(),
  waSendText: vi.fn(),
  waSendMedia: vi.fn(),
  waSendStatus: vi.fn(),
  fbPost: vi.fn(),
  fbStory: vi.fn(),
  igPost: vi.fn(),
  igStory: vi.fn(),
}))
const offers = vi.hoisted(() => ({ list: [] as DiffusionOffer[] }))
const email = vi.hoisted(() => ({ sendEmail: vi.fn() }))

vi.mock('./channels', () => ({ ...channels, whatsappDownMessage: (s: string) => `WhatsApp indisponible (${s})` }))
vi.mock('@/lib/email/send', () => email)
vi.mock('@/lib/inbox/offers', () => ({
  loadOffers: async () => offers.list,
  coverUrlAllowed: (c: string | null) => (c ? `https://www.studia.academy${c}` : null),
}))

import { claimFlux, runAllDrips, runFlux, type Client } from './runner'

type Row = Record<string, unknown>

/** Faux client Supabase en mémoire : juste ce que le moteur utilise. */
function fakeClient(tables: Record<string, Row[]>) {
  const field = (path: string) => path.split('->>')[1]
  const from = (name: string) => {
    tables[name] ??= []
    const filters: ((r: Row) => boolean)[] = []
    let patch: Row | null = null
    const rows = () => tables[name].filter((r) => filters.every((f) => f(r)))
    const run = () => {
      const hit = rows()
      if (patch) for (const r of hit) Object.assign(r, patch)
      return { data: hit.map((r) => ({ ...r })), error: null }
    }
    const q = {
      select: () => q,
      eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
      in: (col: string, v: unknown[]) => (filters.push((r) => v.includes(r[col])), q),
      not: () => q,
      order: () => q,
      limit: () => q,
      filter: (path: string, _op: string, v: unknown) => (filters.push((r) => ((r.value as Row)?.[field(path)] ?? null) === v), q),
      is: (path: string, v: unknown) => (filters.push((r) => ((r.value as Row)?.[field(path)] ?? null) === v), q),
      update: (p: Row) => ((patch = p), q),
      insert: async (r: Row) => (tables[name].push(r), { error: null }),
      maybeSingle: async () => ({ data: rows()[0] ? { ...rows()[0] } : null, error: null }),
      then: (resolve: (v: unknown) => void) => Promise.resolve(run()).then(resolve),
    }
    return q
  }
  return { from } as unknown as Client
}

const NOW = new Date('2026-12-02T08:10:00.000Z') // 9 h 10 à Libreville
const GROUP = '120363000000000001@g.us'

function offer(n: number, category = 'Bureautique'): DiffusionOffer {
  return {
    key: `formation:00000000-0000-4000-8000-00000000000${n}`,
    source: 'formation',
    id: `00000000-0000-4000-8000-00000000000${n}`,
    group: 'formation',
    title: `Formation ${n}`,
    subtitle: null,
    price: 25000,
    cover: `/covers/${n}.jpg`,
    coverUrl: null,
    url: `https://www.studia.academy/formations/en-ligne/f-${n}`,
    ref: `f-${n}`,
    date: null,
    place: null,
    duration: null,
    category,
  }
}

function campaign(patch: Partial<DripConfig> = {}): Row {
  return { key: 'diffusion:1', value: { ...DEFAULT_DRIP_CONFIG, enabled: true, group_id: GROUP, product_hours: [9, 18], ...patch } }
}

beforeEach(() => {
  vi.stubGlobal('setTimeout', (fn: () => void) => (fn(), 0))
  for (const fn of Object.values(channels)) fn.mockReset()
  channels.whatsappHealth.mockResolvedValue({ ok: true, status: 'WORKING' })
  for (const fn of [channels.waSendText, channels.waSendMedia, channels.waSendStatus]) fn.mockResolvedValue({ ok: true })
  email.sendEmail.mockReset().mockResolvedValue(true)
  offers.list = [offer(1), offer(2), offer(3), offer(4), offer(5, 'Langues')]
})
afterEach(() => vi.unstubAllGlobals())

describe('claimFlux', () => {
  it('deux prises simultanées du même verrou : une seule gagne', async () => {
    const tables = { wa_settings: [campaign()] }
    const client = fakeClient(tables)
    const results = await Promise.all([
      claimFlux(client, 'products', 1, null, NOW, 'Bureautique'),
      claimFlux(client, 'products', 1, null, NOW, 'Bureautique'),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect((tables.wa_settings[0].value as DripConfig).cursor).toBe(1)
  })
  it('le verrou des annonces ne bloque pas celui des offres', async () => {
    const client = fakeClient({ wa_settings: [campaign({ media_last_run_at: NOW.toISOString() })] })
    expect(await claimFlux(client, 'products', 1, null, NOW, 'x')).toBe(true)
  })
})

describe('runFlux', () => {
  it('à 9 h 10 : en-tête puis 3 offres dans le groupe, curseur avancé, journal écrit', async () => {
    const tables: Record<string, Row[]> = { wa_settings: [campaign()], playbook_log: [] }
    const result = await runFlux(fakeClient(tables), { actor: 'cron', slot: 1, flux: 'products' }, NOW)
    expect(result).toMatchObject({ sent: true })
    expect(channels.waSendText).toHaveBeenCalledTimes(1)
    expect(channels.waSendText.mock.calls[0][1]).toContain('*Bureautique*')
    expect(channels.waSendMedia).toHaveBeenCalledTimes(3)
    expect(channels.waSendMedia.mock.calls[0][1]).toBe('https://www.studia.academy/covers/1.jpg')
    expect((tables.wa_settings[0].value as DripConfig).cursor).toBe(1)
    expect(tables.playbook_log[0]).toMatchObject({ ritual: 'diffusion:1', done_by: 'cron' })
    expect(String(tables.playbook_log[0].note)).toContain('Bureautique (1/2) · groupe 4')
  })
  it('déjà publié dans l’heure, hors créneau, en pause : rien ne part', async () => {
    const run = (patch: Partial<DripConfig>) => runFlux(fakeClient({ wa_settings: [campaign(patch)] }), { actor: 'cron', slot: 1, flux: 'products' }, NOW)
    expect(await run({ last_run_at: '2026-12-02T08:01:00.000Z' })).toEqual({ skipped: 'already_sent_this_hour' })
    expect(await run({ product_hours: [12] })).toEqual({ skipped: 'not_scheduled' })
    expect(await run({ enabled: false })).toEqual({ skipped: 'disabled' })
    expect(channels.waSendText).not.toHaveBeenCalled()
  })
  it('trois déclenchements dans la même heure : une seule publication', async () => {
    const tables: Record<string, Row[]> = { wa_settings: [campaign()], playbook_log: [] }
    const client = fakeClient(tables)
    for (let i = 0; i < 3; i++) await runAllDrips(client, { actor: 'cron' }, NOW)
    expect(channels.waSendText).toHaveBeenCalledTimes(1)
    expect(tables.playbook_log).toHaveLength(1)
  })
  it('WhatsApp déconnecté : aucun envoi WhatsApp, e-mail aux admins, bilan lisible', async () => {
    channels.whatsappHealth.mockResolvedValue({ ok: false, status: 'SCAN_QR_CODE' })
    const tables: Record<string, Row[]> = {
      wa_settings: [campaign()],
      playbook_log: [],
      collaborators: [{ email: 'admin@example.org', role: 'admin', is_active: true }],
    }
    const result = await runFlux(fakeClient(tables), { actor: 'cron', slot: 1, flux: 'products' }, NOW)
    expect(channels.waSendMedia).not.toHaveBeenCalled()
    expect(email.sendEmail).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ sent: true, report: { group: { sent: 0, errors: ['WhatsApp indisponible (SCAN_QR_CODE)'] } } })
  })
  it('aperçu (dry) : le plan, sans envoi ni verrou', async () => {
    const tables = { wa_settings: [campaign()] }
    const result = await runFlux(fakeClient(tables), { actor: 'Awa', slot: 1, flux: 'products', dry: true }, NOW)
    expect(result).toMatchObject({ dry: true })
    expect(channels.waSendText).not.toHaveBeenCalled()
    expect((tables.wa_settings[0].value as DripConfig).last_run_at).toBeNull()
  })
})
