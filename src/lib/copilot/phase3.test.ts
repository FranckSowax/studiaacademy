import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)

import { DELETE, PUT } from '@/app/api/inbox/conversations/[id]/copilot/fields/route'
import { analyzeForCopilot, type ChatFn } from './analyze'
import { CorrectionError, resetCorrection, saveCorrection } from './corrections'
import { getCopilotPanel, type CopilotPanelDto } from './panel-state'
import { fakeDb } from './test-fake-db'

const CONV = '22222222-2222-4222-8222-222222222222'
const me = { id: 'u1', name: 'Awa', role: 'collab' as const }

function seed() {
  return fakeDb({
    wa_conversations: [{ id: CONV, last_inbound_at: '2026-12-17T09:05:00.000Z', copilot_lock_at: null }],
    wa_messages: [
      { id: 'w1', public_ref: 'r1', conversation_id: CONV, from_me: false, type: 'chat', text: 'Je suis comptable, nous sommes 3', sent_at: '2026-12-17T09:00:00.000Z' },
    ],
  })
}

const chat: ChatFn = async () => ({
  content: JSON.stringify({
    intent: 'explore_offer',
    confidence: 'medium',
    criteria: { format: 'online', participants: 3 },
    facts: [{ key: 'job', value: 'comptable', source: 1, certain: false }],
  }),
  usage: null,
  cost: { amount: null, currency: null },
  model: 'test',
})

const panel = async (db: never) => (await getCopilotPanel(CONV, { db })) as CopilotPanelDto
const field = (p: CopilotPanelDto, key: string) => [...p.criteria, ...p.facts].find((f) => f.key === key)

describe('corrections', () => {
  it('corriger l’emporte sur l’analyse et survit à une ré-analyse', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat })
    await saveCorrection(CONV, me, { kind: 'criterion', key: 'participants', state: 'corrected', value: '8' }, { db })
    expect(field(await panel(db), 'participants')).toMatchObject({ value: 8, state: 'corrected', display: '8 personnes' })

    await analyzeForCopilot(CONV, me, { db, chat })
    expect(field(await panel(db), 'participants')).toMatchObject({ value: 8, state: 'corrected' })
  })

  it('confirmer une information incertaine la rend connue et garde sa source', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat })
    expect(field(await panel(db), 'job')).toMatchObject({ state: 'uncertain', sourceRef: 'r1' })
    await saveCorrection(CONV, me, { kind: 'fact', key: 'job', state: 'confirmed', value: 'comptable' }, { db })
    expect(field(await panel(db), 'job')).toMatchObject({ state: 'confirmed', sourceRef: 'r1' })
  })

  it('effacer puis rendre à l’analyse', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat })
    await saveCorrection(CONV, me, { kind: 'criterion', key: 'format', state: 'cleared' }, { db })
    expect(field(await panel(db), 'format')).toMatchObject({ value: null, state: 'cleared' })
    await resetCorrection(CONV, me, { kind: 'criterion', key: 'format' }, { db })
    expect(field(await panel(db), 'format')).toMatchObject({ value: 'online', state: 'detected' })
  })

  it('forcer l’intention change le plan d’écran et la copie sur la conversation ; rendre la rétablit', async () => {
    const { db, tables } = seed()
    await analyzeForCopilot(CONV, me, { db, chat })
    await saveCorrection(CONV, me, { kind: 'intent', key: 'intent', state: 'corrected', value: 'company' }, { db })
    const forced = await panel(db)
    expect(forced).toMatchObject({ intent: 'company', intentSource: 'forced' })
    expect(forced.sections.map((s) => s.id)).toContain('company')
    expect(tables.wa_conversations[0].copilot_intent).toBe('company')

    await resetCorrection(CONV, me, { kind: 'intent', key: 'intent' }, { db })
    expect(await panel(db)).toMatchObject({ intent: 'explore_offer', intentSource: 'model' })
    expect(tables.wa_conversations[0].copilot_intent).toBe('explore_offer')
  })

  it('journalise chaque geste sans la valeur saisie', async () => {
    const { db, tables } = seed()
    await saveCorrection(CONV, me, { kind: 'fact', key: 'organization', state: 'corrected', value: 'Banque X' }, { db })
    await saveCorrection(CONV, me, { kind: 'intent', key: 'intent', state: 'corrected', value: 'company' }, { db })
    await resetCorrection(CONV, me, { kind: 'fact', key: 'organization' }, { db })
    expect(tables.wa_copilot_audit.map((a) => [a.action, a.details])).toEqual([
      ['field.correct', { kind: 'fact', key: 'organization', state: 'corrected' }],
      ['intent.force', { kind: 'intent', key: 'intent', state: 'corrected', to: 'company' }],
      ['field.reset', { kind: 'fact', key: 'organization' }],
    ])
    expect(JSON.stringify(tables.wa_copilot_audit)).not.toContain('Banque X')
    expect(tables.wa_copilot_fields[0]).toMatchObject({ author_id: 'u1', author_name: 'Awa', kind: 'intent' })
  })

  it('refuse une correction invalide, une conversation inconnue, un copilote coupé', async () => {
    const { db, tables } = seed()
    await expect(saveCorrection(CONV, me, { kind: 'fact', key: 'salaire', state: 'corrected', value: 'x' }, { db })).rejects.toBeInstanceOf(CorrectionError)
    await expect(saveCorrection(CONV, me, { kind: 'criterion', key: 'participants', state: 'corrected', value: 'beaucoup' }, { db })).rejects.toThrow(/invalide/)
    await expect(resetCorrection(CONV, me, { kind: 'fact', key: '__proto__' }, { db })).rejects.toThrow(/inconnue/)
    await expect(
      saveCorrection('33333333-3333-4333-8333-333333333333', me, { kind: 'fact', key: 'job', state: 'cleared' }, { db }),
    ).rejects.toMatchObject({ status: 404 })
    tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    await expect(saveCorrection(CONV, me, { kind: 'fact', key: 'job', state: 'cleared' }, { db })).rejects.toMatchObject({ status: 409 })
    expect(tables.wa_copilot_fields ?? []).toEqual([])
  })
})

describe('route des corrections', () => {
  const url = `http://localhost/api/inbox/conversations/${CONV}/copilot/fields`
  const params = (id = CONV) => ({ params: Promise.resolve({ id }) })
  const req = (method: string, body: unknown) => new NextRequest(url, { method, body: JSON.stringify(body) })

  beforeEach(() => vi.clearAllMocks())

  it('sans accès : 403, rien n’est lu', async () => {
    identity.getInboxIdentity.mockResolvedValue(null)
    expect((await PUT(req('PUT', {}), params())).status).toBe(403)
    expect(admin.createAdminClient).not.toHaveBeenCalled()
  })

  it('corps invalide → 400 ; correction refusée → 400 avec la raison', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    admin.createAdminClient.mockReturnValue(seed().db)
    expect((await PUT(req('PUT', ['x']), params())).status).toBe(400)
    const res = await PUT(req('PUT', { kind: 'fact', key: 'salaire', state: 'corrected', value: 1 }), params())
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/invalide/)
  })

  it('PUT puis DELETE renvoient le panneau à jour', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    admin.createAdminClient.mockReturnValue(seed().db)
    const put = await PUT(req('PUT', { kind: 'criterion', key: 'theme', state: 'corrected', value: 'Bureautique' }), params())
    expect(put.status).toBe(200)
    expect(field((await put.json()).panel, 'theme')).toMatchObject({ value: 'Bureautique', state: 'corrected' })
    const del = await DELETE(req('DELETE', { kind: 'criterion', key: 'theme' }), params())
    expect(del.status).toBe(200)
    // Inconnue et non requise pour une intention incertaine : elle n'est plus affichée.
    expect(field((await del.json()).panel, 'theme')).toBeUndefined()
  })
})
