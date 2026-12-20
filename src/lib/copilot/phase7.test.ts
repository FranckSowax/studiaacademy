import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)

import { POST as postTransfer } from '@/app/api/inbox/conversations/[id]/copilot/transfer/route'
import { GET as getMetricsRoute } from '@/app/api/inbox/copilot/metrics/route'
import { PUT as putTask } from '@/app/api/inbox/copilot/tasks/[taskId]/route'
import { getDossier, type DossierDto } from './dossier'
import { getCopilotMetrics } from './metrics'
import { aggregateMetrics, type AuditRow } from './metrics-rules'
import { opportunityScore, SCORE_RULES, type ScoreInput } from './score'
import { closeTask, createTask, listActions, listConversationTasks, taskDefaults } from './tasks'
import { fakeDb, FAKE_NOW } from './test-fake-db'
import { answerTransfer, requestTransfer } from './transfer'

const CONV = '22222222-2222-4222-8222-222222222222'
const NOW = new Date(FAKE_NOW)
const awa = { id: 'u1', name: 'Awa' }
const paul = { id: 'u2', name: 'Paul' }
const lea = { id: 'u4', name: 'Léa' }
const hours = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString()

// ── Score ─────────────────────────

const base: ScoreInput = {
  intent: 'explore_offer',
  known: () => false,
  offerSent: false,
  enrollmentPending: false,
  enrollmentPaid: false,
  lastInboundAt: null,
  stage: null,
  now: NOW,
}
const knows = (...keys: string[]) => (_: string, key: string) => keys.includes(key)

describe('score d’opportunité', () => {
  it('huit règles au plus, dont les poids font 100', () => {
    expect(SCORE_RULES.length).toBeLessThanOrEqual(8)
    expect(SCORE_RULES.reduce((s, r) => s + r.weight, 0)).toBe(100)
  })

  it('additionne les règles remplies et les montre toutes', () => {
    const r = opportunityScore({ ...base, known: knows('offerName', 'payer'), lastInboundAt: hours(-2) })
    expect(r).toMatchObject({ applicable: true, score: 60, level: 'medium' }) // 20 + 15 + 15 + 10
    expect(r.applicable && r.rules).toHaveLength(8)
  })

  it('une règle sans objet sort du calcul et ne pénalise pas', () => {
    const r = opportunityScore({ ...base, intent: 'company', known: knows('deadline', 'payer'), lastInboundAt: hours(-2) })
    expect(r).toMatchObject({ applicable: true, score: 100, level: 'high' })
    expect(r.applicable && r.rules.map((x) => x.key)).toEqual(['intent', 'period', 'budget', 'active'])
  })

  it('l’activité se périme à 48 h ; une intention incertaine ne rapporte rien', () => {
    expect(opportunityScore({ ...base, intent: 'uncertain', lastInboundAt: hours(-47) })).toMatchObject({ score: 10, level: 'low' })
    expect(opportunityScore({ ...base, intent: 'uncertain', lastInboundAt: hours(-48) })).toMatchObject({ score: 0 })
  })

  it('pas de score quand il n’y a rien à vendre', () => {
    expect(opportunityScore({ ...base, intent: 'complaint' }).applicable).toBe(false)
    expect(opportunityScore({ ...base, intent: 'learner_support' }).applicable).toBe(false)
    expect(opportunityScore({ ...base, enrollmentPaid: true })).toEqual({ applicable: false, reason: 'inscription déjà payée' })
    expect(opportunityScore({ ...base, stage: 'lost' })).toEqual({ applicable: false, reason: 'dossier perdu' })
  })
})

// ── Transfert ─────────────────────────

function seed(conversation: Record<string, unknown> = {}, extra: Record<string, Record<string, unknown>[]> = {}) {
  return fakeDb({
    wa_conversations: [{ id: CONV, name: 'Mme Ndong', assigned_to: 'u1', assigned_name: 'Awa', last_inbound_at: hours(-3), ...conversation }],
    collaborators: [
      { user_id: 'u1', full_name: 'Awa', role: 'collab', is_active: true },
      { user_id: 'u2', full_name: 'Paul', role: 'collab', is_active: true },
      { user_id: 'u3', full_name: 'Ancien', role: 'collab', is_active: false },
    ],
    ...extra,
  })
}
const steps = (tables: Record<string, Record<string, unknown>[]>) =>
  (tables.wa_copilot_audit ?? []).map((a) => [a.action, (a.details as { step?: string }).step])

describe('transfert', () => {
  it('la conversation ne change de responsable qu’à l’acceptation', async () => {
    const { db, tables } = seed()
    const t = await requestTransfer(CONV, { toId: 'u2', reason: 'Parle anglais' }, awa, { db, now: NOW })
    expect(t).toMatchObject({ kind: 'transfer', assigneeId: 'u2', label: 'Parle anglais', status: 'open' })
    expect(tables.wa_conversations[0].assigned_to).toBe('u1')

    const done = await answerTransfer(t.id, 'accepted', paul, { db, now: NOW })
    expect(done).toMatchObject({ status: 'done', closeReasonLabel: 'Accepté' })
    expect(tables.wa_conversations[0]).toMatchObject({ assigned_to: 'u2', assigned_name: 'Paul', assigned_at: FAKE_NOW })
    expect(steps(tables)).toEqual([
      ['transfer', 'request'],
      ['transfer', 'accept'],
    ])
    expect(JSON.stringify(tables.wa_copilot_audit)).not.toContain('anglais')
  })

  it('un refus laisse la conversation à son responsable et prévient l’auteur', async () => {
    const { db, tables } = seed()
    const t = await requestTransfer(CONV, { toId: 'u2' }, awa, { db, now: NOW })
    expect(await answerTransfer(t.id, 'declined', paul, { db, now: NOW })).toMatchObject({ status: 'cancelled', closeReasonLabel: 'Refusé' })
    expect(tables.wa_conversations[0].assigned_to).toBe('u1')
    const { open } = await listConversationTasks(CONV, { db, now: NOW })
    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({ kind: 'verification', assigneeId: 'u1', label: 'Transfert refusé par Paul' })
  })

  it('seul le destinataire répond, une seule fois', async () => {
    const { db } = seed()
    const t = await requestTransfer(CONV, { toId: 'u2' }, awa, { db, now: NOW })
    await expect(answerTransfer(t.id, 'accepted', lea, { db, now: NOW })).rejects.toMatchObject({ status: 403 })
    await answerTransfer(t.id, 'accepted', paul, { db, now: NOW })
    await expect(answerTransfer(t.id, 'declined', paul, { db, now: NOW })).rejects.toMatchObject({ status: 409 })
    await expect(answerTransfer('zz', 'accepted', paul, { db, now: NOW })).rejects.toMatchObject({ status: 404 })
  })

  it('refuse : soi-même, compte inactif, second transfert en attente, conversation d’un autre', async () => {
    const { db } = seed()
    await expect(requestTransfer(CONV, { toId: 'u1' }, awa, { db, now: NOW })).rejects.toMatchObject({ status: 400 })
    await expect(requestTransfer(CONV, {}, awa, { db, now: NOW })).rejects.toMatchObject({ status: 400 })
    await expect(requestTransfer(CONV, { toId: 'u3' }, awa, { db, now: NOW })).rejects.toMatchObject({ status: 400 })
    await requestTransfer(CONV, { toId: 'u2' }, awa, { db, now: NOW })
    await expect(requestTransfer(CONV, { toId: 'u2' }, awa, { db, now: NOW })).rejects.toMatchObject({ status: 409 })

    const other = seed({ assigned_to: 'u1' })
    await expect(requestTransfer(CONV, { toId: 'u2' }, lea, { db: other.db, now: NOW })).rejects.toMatchObject({ status: 403 })
    await expect(requestTransfer(CONV, { toId: 'u2' }, { ...lea, role: 'admin' }, { db: other.db, now: NOW })).resolves.toBeTruthy()
  })

  it('un transfert ne se crée ni ne se termine comme une tâche ordinaire', async () => {
    const { db } = seed()
    await expect(createTask(CONV, { kind: 'transfer', dueAt: hours(2), assigneeId: 'u2' }, awa, { db, now: NOW })).rejects.toMatchObject({ status: 400 })
    expect((await taskDefaults({ db, now: NOW })).kinds.map((k) => k.key)).not.toContain('transfer')
    const t = await requestTransfer(CONV, { toId: 'u2' }, awa, { db, now: NOW })
    await expect(closeTask(t.id, 'done', paul, { db, now: NOW })).rejects.toMatchObject({ status: 400 })
    await expect(closeTask(t.id, 'cancelled', lea, { db, now: NOW })).rejects.toMatchObject({ status: 403 })
    expect(await closeTask(t.id, 'cancelled', awa, { db, now: NOW })).toMatchObject({ closeReasonLabel: 'Annulée' })
  })

  it('« Mes actions » montre un transfert même si son échéance tombe demain', async () => {
    const late = new Date('2026-12-17T21:30:00.000Z') // 22 h 30 à Libreville
    const { db } = seed()
    await requestTransfer(CONV, { toId: 'u2' }, awa, { db, now: late })
    const r = await listActions({ me: paul, scope: 'mine' }, { db, now: late })
    expect(r.items).toHaveLength(1)
    expect(r).toMatchObject({ counts: { overdue: 0, today: 0, transfers: 1 }, meId: 'u2' })
  })
})

// ── Mesures ─────────────────────────

const ev = (action: string, details: Record<string, unknown>, conversation = CONV, at = hours(-1)): AuditRow => ({
  action,
  details,
  conversation_id: conversation,
  created_at: at,
})
const many = (n: number, f: (i: number) => AuditRow) => Array.from({ length: n }, (_, i) => f(i))

describe('mesures', () => {
  it('compte la dernière analyse de chaque conversation, pas toutes', () => {
    const m = aggregateMetrics({
      audit: [
        ev('analysis.run', { ok: true, intent: 'company' }, 'a', hours(-1)),
        ev('analysis.run', { ok: true, intent: 'uncertain' }, 'a', hours(-9)),
        ev('analysis.run', { ok: true, intent: 'uncertain' }, 'b'),
        ev('analysis.run', { ok: false, code: 'invalid_response' }, 'c'),
      ],
      tasks: [],
      stages: [],
    })
    expect(m.analyses).toEqual({ run: 4, failed: 1, conversations: 2 })
    expect(m.uncertain).toEqual({ count: 1, share: 50 })
    expect(m.hints).toEqual([]) // volume trop faible pour conclure
  })

  it('suggestions, corrections, étapes, tâches et transferts', () => {
    const task = { kind: 'follow_up', status: 'open', close_reason: null, closed_by: null, assignee_id: 'u1' }
    const m = aggregateMetrics({
      audit: [
        ev('suggestion.generate', { ok: true, kept: 2, rejected: 1, rejected_amount: 1 }),
        ev('suggestion.use', { strategy: 'qualify', outcome: 'chosen' }),
        ev('suggestion.use', { strategy: 'qualify', outcome: 'sent_modified' }),
        ev('field.correct', { kind: 'criterion', key: 'budgetMax' }),
        ev('field.clear', { kind: 'criterion', key: 'budgetMax' }),
        ev('intent.force', { kind: 'intent', to: 'company' }),
        ev('stage.change', { followsSuggestion: true }),
      ],
      tasks: [
        task,
        { ...task, status: 'cancelled', close_reason: 'client_replied', closed_by: 'system' },
        { ...task, kind: 'transfer', status: 'cancelled', close_reason: 'cancelled', closed_by: 'u1' },
        { ...task, kind: 'transfer', status: 'cancelled', close_reason: 'cancelled', closed_by: 'u9' },
      ],
      stages: [
        { copilot_pipeline: 'individual', copilot_stage: 'lost', copilot_lost_reason: 'price' },
        { copilot_pipeline: null, copilot_stage: null, copilot_lost_reason: null },
      ],
    })
    expect(m.suggestions).toMatchObject({ kept: 2, rejected: 1, rejectedShare: 33, chosen: 1, modifiedShare: 100 })
    expect(m.suggestions.reasons).toEqual([{ key: 'amount', label: 'montant', count: 1 }])
    expect(m.corrections.fields).toEqual([{ key: 'budgetMax', label: 'Budget par personne', count: 2 }])
    expect(m.corrections.intentsTo[0].label).toBe('Entreprise')
    expect(m.stages).toMatchObject({ changes: 1, followedSuggestion: 1 })
    expect(m.stages.current[0].label).toBe('Particulier · Perdu')
    expect(m.stages.lostReasons[0].label).toBe('Prix')
    expect(m.tasks).toEqual({ created: 2, done: 0, open: 1, cancelled: 0, clientReplied: 1 })
    expect(m.transfers).toEqual({ requested: 2, accepted: 0, declined: 1, open: 0 })
  })

  it('propose une révision quand le volume le permet', () => {
    const m = aggregateMetrics({
      audit: [
        ...many(20, (i) => ev('analysis.run', { ok: true, intent: i < 5 ? 'uncertain' : 'payment' }, `c${i}`)),
        ...many(10, () => ev('suggestion.use', { outcome: 'sent_modified' })),
      ],
      tasks: [],
      stages: [],
    })
    expect(m.hints).toHaveLength(2)
    expect(m.hints[0]).toContain('25 %')
    expect(m.hints[1]).toContain('réécrites')
  })

  it('lit au-delà de 1 000 lignes et seulement les trente derniers jours', async () => {
    const audit = [
      ...many(1500, (i) => ({ ...ev('field.confirm', { key: 'theme' }), id: String(i).padStart(5, '0') })),
      ev('field.confirm', {}, CONV, hours(-24 * 31)),
    ]
    const { db } = fakeDb({ wa_copilot_audit: audit as never })
    const r = await getCopilotMetrics({ db, now: NOW })
    expect(r.metrics.corrections.confirmed).toBe(1500)
    expect(r.truncated).toBe(false)
  })
})

// ── Dossier et routes ─────────────────────────

describe('dossier et routes', () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
  const body = (method: string, value: unknown) => new NextRequest('http://x', { method, body: JSON.stringify(value) })

  beforeEach(() => identity.getInboxIdentity.mockResolvedValue({ ...awa, role: 'collab' }))

  it('le dossier porte le score, calculé sur les mêmes preuves', async () => {
    const { db } = seed(
      { last_inbound_at: new Date(Date.now() - 3600_000).toISOString() },
      {
        wa_copilot_fields: [{ conversation_id: CONV, kind: 'intent', key: 'intent', state: 'corrected', value: 'explore_offer' }],
        wa_carts: [{ id: 'c1', conversation_id: CONV, status: 'sent' }],
      },
    )
    expect(((await getDossier(CONV, { db })) as DossierDto).score).toMatchObject({ applicable: true, score: 40 }) // 20 + 10 + 10
  })

  it('mesures : administrateurs seulement', async () => {
    expect((await getMetricsRoute()).status).toBe(403)
    identity.getInboxIdentity.mockResolvedValue(null)
    expect((await getMetricsRoute()).status).toBe(403)
    identity.getInboxIdentity.mockResolvedValue({ ...awa, role: 'admin' })
    admin.createAdminClient.mockReturnValue(seed().db)
    expect((await getMetricsRoute()).status).toBe(200)
  })

  it('transfert de bout en bout ; copilote coupé → 409', async () => {
    const { db, tables } = seed()
    admin.createAdminClient.mockReturnValue(db)
    const res = await postTransfer(body('POST', { toId: 'u2' }), ctx(CONV))
    expect(res.status).toBe(201)
    const { task } = await res.json()
    const answer = () => putTask(body('PUT', { status: 'accepted' }), { params: Promise.resolve({ taskId: '55555555-5555-4555-8555-555555555555' }) })
    expect((await answer()).status).toBe(404)
    identity.getInboxIdentity.mockResolvedValue({ ...paul, role: 'collab' })
    expect((await putTask(body('PUT', { status: 'accepted' }), { params: Promise.resolve({ taskId: task.id }) })).status).toBe(200)
    expect(tables.wa_conversations[0].assigned_to).toBe('u2')
    tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    expect((await postTransfer(body('POST', { toId: 'u1' }), ctx(CONV))).status).toBe(409)
  })
})
