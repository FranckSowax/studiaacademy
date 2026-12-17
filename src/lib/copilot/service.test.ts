import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)

import { GET, PUT } from '@/app/api/inbox/copilot/settings/route'
import {
  acquireAnalysisLock,
  copilotForcedOff,
  getCopilotSettings,
  logCopilotEvent,
  releaseAnalysisLock,
  saveCopilotSettings,
} from './service'
import { DEFAULT_COPILOT_SETTINGS } from './settings-rules'

// ── Fausse base : juste ce que les services utilisent ──

type Row = Record<string, unknown>

function fakeDb(tables: Record<string, Row[]> = {}) {
  const t = (name: string) => (tables[name] ??= [])
  const from = (name: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let patch: Row | null = null
    const q = {
      select: () => q,
      eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), q),
      // Sous-ensemble de la syntaxe PostgREST utilisée par acquireAnalysisLock
      or: (expr: string) => {
        const cutoff = /lt\."([^"]+)"/.exec(expr)?.[1] ?? ''
        filters.push((r) => r.copilot_lock_at == null || String(r.copilot_lock_at) < cutoff)
        return q
      },
      update: (p: Row) => ((patch = p), q),
      maybeSingle: async () => ({ data: t(name).find((r) => filters.every((f) => f(r))) ?? null, error: null }),
      then: (resolve: (v: { data: Row[]; error: null }) => void) => {
        const rows = t(name).filter((r) => filters.every((f) => f(r)))
        if (patch) for (const r of rows) Object.assign(r, patch)
        resolve({ data: rows, error: null })
      },
      upsert: async (row: Row) => {
        const i = t(name).findIndex((r) => r.key === row.key)
        if (i >= 0) t(name)[i] = row
        else t(name).push(row)
        return { error: null }
      },
      insert: async (row: Row) => (t(name).push(row), { error: null }),
    }
    return q
  }
  return { db: { from } as never, tables }
}

const me = { id: 'u1', name: 'Awa', role: 'admin' as const }

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('réglages', () => {
  it('base vide → réglages par défaut', async () => {
    const { db } = fakeDb()
    expect(await getCopilotSettings(db)).toEqual(DEFAULT_COPILOT_SETTINGS)
  })

  it('l’arrêt d’urgence par variable d’environnement coupe le copilote', async () => {
    vi.stubEnv('INBOX_COPILOT_DISABLED', 'true')
    expect(copilotForcedOff()).toBe(true)
    const { db } = fakeDb({ wa_settings: [{ key: 'copilot_settings', value: { enabled: true } }] })
    expect((await getCopilotSettings(db)).enabled).toBe(false)
  })

  it('enregistre une modification et journalise seulement ce qui change', async () => {
    const { db, tables } = fakeDb()
    const next = await saveCopilotSettings(me, { enabled: false, lockSeconds: 'x', analysisMessages: 30 }, db)
    expect(next).toEqual({ ...DEFAULT_COPILOT_SETTINGS, enabled: false, analysisMessages: 30 })
    expect(tables.wa_settings[0]).toEqual({ key: 'copilot_settings', value: next })
    expect(tables.wa_copilot_audit).toEqual([
      expect.objectContaining({ actor_id: 'u1', action: 'settings.update', details: { enabled: false, analysisMessages: 30 } }),
    ])

    await saveCopilotSettings(me, { enabled: false }, db)
    expect(tables.wa_copilot_audit).toHaveLength(1)
  })
})

describe('journal', () => {
  it('nettoie les détails et ignore une action inconnue', async () => {
    const { db, tables } = fakeDb()
    await logCopilotEvent({ actor: me, action: 'field.correct', conversationId: 'c1', details: { key: 'job', text: 'secret' } }, db)
    await logCopilotEvent({ actor: me, action: 'drop.all' as never }, db)
    expect(tables.wa_copilot_audit).toEqual([
      { actor_id: 'u1', actor_name: 'Awa', action: 'field.correct', conversation_id: 'c1', details: { key: 'job' } },
    ])
  })

  it('ne lève jamais, même si la base échoue', async () => {
    const db = { from: () => ({ insert: async () => { throw new Error('panne') } }) } as never
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(logCopilotEvent({ actor: me, action: 'send' }, db)).resolves.toBeUndefined()
    spy.mockRestore()
  })
})

describe('verrou d’analyse', () => {
  const now = new Date('2026-12-17T10:00:00.000Z')

  it('un seul des deux appels simultanés obtient le verrou', async () => {
    const { db } = fakeDb({ wa_conversations: [{ id: 'c1', copilot_lock_at: null }] })
    expect(await acquireAnalysisLock('c1', 120, now, db)).toBe(true)
    expect(await acquireAnalysisLock('c1', 120, now, db)).toBe(false)
  })

  it('un verrou périmé se reprend ; libérer le rend disponible', async () => {
    const { db, tables } = fakeDb({ wa_conversations: [{ id: 'c1', copilot_lock_at: '2026-12-17T09:50:00.000Z' }] })
    expect(await acquireAnalysisLock('c1', 120, now, db)).toBe(true)
    await releaseAnalysisLock('c1', db)
    expect(tables.wa_conversations[0].copilot_lock_at).toBeNull()
    expect(await acquireAnalysisLock('c1', 120, now, db)).toBe(true)
  })

  it('conversation inconnue → pas de verrou', async () => {
    const { db } = fakeDb({ wa_conversations: [] })
    expect(await acquireAnalysisLock('zz', 120, now, db)).toBe(false)
  })
})

describe('route des réglages', () => {
  const put = (body: unknown) =>
    PUT(new NextRequest('http://localhost/api/inbox/copilot/settings', { method: 'PUT', body: JSON.stringify(body) }))

  beforeEach(() => {
    vi.clearAllMocks()
    admin.createAdminClient.mockReturnValue(fakeDb().db)
  })

  it('sans accès à la messagerie : 403, aucune lecture', async () => {
    identity.getInboxIdentity.mockResolvedValue(null)
    expect((await GET()).status).toBe(403)
    expect((await put({ settings: { enabled: false } })).status).toBe(403)
    expect(admin.createAdminClient).not.toHaveBeenCalled()
  })

  it('un collaborateur lit mais ne modifie pas', async () => {
    identity.getInboxIdentity.mockResolvedValue({ ...me, role: 'collab' })
    const res = await GET()
    expect(await res.json()).toEqual({ settings: DEFAULT_COPILOT_SETTINGS, forcedOff: false, canEdit: false })
    expect((await put({ settings: { enabled: false } })).status).toBe(403)
  })

  it('un admin modifie ; corps invalide → 400', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    expect((await put({ settings: [] })).status).toBe(400)
    expect((await put('x')).status).toBe(400)
    const res = await put({ settings: { enabled: false } })
    expect(res.status).toBe(200)
    expect((await res.json()).settings.enabled).toBe(false)
  })
})
