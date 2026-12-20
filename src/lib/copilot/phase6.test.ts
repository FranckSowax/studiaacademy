import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)

import { PUT as putDossier } from '@/app/api/inbox/conversations/[id]/copilot/dossier/route'
import { POST as postTask } from '@/app/api/inbox/conversations/[id]/copilot/tasks/route'
import { GET as getActions } from '@/app/api/inbox/copilot/tasks/route'
import { PUT as putTask } from '@/app/api/inbox/copilot/tasks/[taskId]/route'
import { DossierError, getDossier, linkCompany, setStage, type DossierDto } from './dossier'
import { dossierStage, stageEvidence } from './dossier-rules'
import { cancelledByReply, defaultDueAt, dueBucket, validateTaskInput } from './task-rules'
import { closeTask, createTask, listActions, listConversationTasks, TaskError } from './tasks'
import { fakeDb, FAKE_NOW } from './test-fake-db'

const CONV = '22222222-2222-4222-8222-222222222222'
const OTHER = '33333333-3333-4333-8333-333333333333'
const COMPANY = '44444444-4444-4444-8444-444444444444'
const NOW = new Date(FAKE_NOW) // 2026-12-17T10:00:00Z = 11 h à Libreville
const me = { id: 'u1', name: 'Awa' }
const TZ = 'Africa/Libreville'
const hours = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString()

const noEvidence = {
  intentKnown: false,
  offerKnown: false,
  needKnown: false,
  offerSent: false,
  enrollmentPending: false,
  enrollmentPaid: false,
  companyQualified: false,
  companyLinked: false,
}

// ── Règles pures : tâches ─────────────────────────

describe('règles des tâches', () => {
  it('une relance porte toujours son brouillon ; les autres types n’en gardent pas', () => {
    expect(validateTaskInput({ kind: 'follow_up', dueAt: hours(2) }, NOW)).toEqual({ ok: false, reason: 'une relance porte son brouillon' })
    const r = validateTaskInput({ kind: 'verification', dueAt: hours(2), draft: 'texte', label: '  Vérifier le paiement ' }, NOW)
    expect(r).toEqual({ ok: true, value: { kind: 'verification', dueAt: hours(2), label: 'Vérifier le paiement', draft: null, assigneeId: null } })
  })

  it('refuse un type inconnu, une échéance passée, trop lointaine ou invalide', () => {
    expect(validateTaskInput({ kind: 'call', dueAt: hours(1) }, NOW)).toMatchObject({ ok: false, reason: 'type de tâche inconnu' })
    expect(validateTaskInput({ kind: 'appointment', dueAt: hours(-1) }, NOW)).toMatchObject({ ok: false, reason: 'échéance déjà passée' })
    expect(validateTaskInput({ kind: 'appointment', dueAt: hours(24 * 400) }, NOW)).toMatchObject({ ok: false, reason: 'échéance à plus d’un an' })
    expect(validateTaskInput({ kind: 'appointment', dueAt: 'demain' }, NOW)).toMatchObject({ ok: false, reason: 'échéance invalide' })
    expect(validateTaskInput({ kind: 'appointment', dueAt: hours(1), label: 'x'.repeat(141) }, NOW)).toMatchObject({ ok: false })
  })

  it('échéance proposée : la relance suit le réglage, les autres un délai fixe', () => {
    expect(defaultDueAt('follow_up', NOW, 48)).toBe(hours(48))
    expect(defaultDueAt('follow_up', NOW, 12)).toBe(hours(12))
    expect(defaultDueAt('verification', NOW, 48)).toBe(hours(4))
  })

  it('une relance tombe si le client a écrit après sa création, pas avant', () => {
    const task = { kind: 'follow_up', status: 'open', created_at: hours(-5) }
    expect(cancelledByReply(task, hours(-1))).toBe(true)
    expect(cancelledByReply(task, hours(-6))).toBe(false)
    expect(cancelledByReply({ ...task, kind: 'appointment' }, hours(-1))).toBe(false)
    expect(cancelledByReply({ ...task, status: 'done' }, hours(-1))).toBe(false)
  })

  it('« aujourd’hui » se compte dans le fuseau de l’entreprise', () => {
    expect(dueBucket(hours(-1), NOW, TZ)).toBe('overdue')
    expect(dueBucket('2026-12-17T22:00:00.000Z', NOW, TZ)).toBe('today') // 23 h locale
    expect(dueBucket('2026-12-17T23:30:00.000Z', NOW, TZ)).toBe('later') // 0 h 30 le 18 en local
  })
})

// ── Règles pures : dossier ─────────────────────────

describe('règles du dossier', () => {
  it('preuves : intention, besoin, inscriptions, structure', () => {
    const known = new Set(['criterion:format', 'criterion:theme', 'criterion:participants', 'fact:organization'])
    const e = stageEvidence({
      intent: 'company',
      known: (k, key) => known.has(`${k}:${key}`),
      offerSent: false,
      inscriptionStatuses: ['en_attente_paiement'],
      companyLinked: false,
    })
    expect(e).toMatchObject({ intentKnown: true, needKnown: true, offerKnown: false, enrollmentPending: true, enrollmentPaid: false, companyQualified: true })
    expect(stageEvidence({ intent: 'first_contact', known: () => false, offerSent: false, inscriptionStatuses: [], companyLinked: false }).intentKnown).toBe(false)
  })

  it('sans étape choisie : parcours selon l’intention, proposition et raisons de refus', () => {
    const d = dossierStage({
      stored: { pipeline: null, stage: null, stageAt: null, lostReason: null },
      intent: 'explore_offer',
      evidence: { ...noEvidence, intentKnown: true },
    })
    expect(d).toMatchObject({ pipeline: 'individual', stage: null, suggested: 'interested', suggestedLabel: 'Intéressé', suggestionDiffers: true })
    expect(d.options.individual.find((o) => o.key === 'customer')).toEqual({
      key: 'customer',
      label: 'Client (payé)',
      allowed: false,
      reason: 'aucune inscription payée pour ce numéro',
    })
    expect(d.evidence.map((e) => e.key)).not.toContain('companyLinked')
  })

  it('un dossier perdu garde son motif et n’est pas contredit par la proposition', () => {
    const d = dossierStage({
      stored: { pipeline: 'individual', stage: 'lost', stageAt: FAKE_NOW, lostReason: 'price' },
      intent: 'explore_offer',
      evidence: { ...noEvidence, intentKnown: true },
    })
    expect(d).toMatchObject({ stage: 'lost', stageLabel: 'Perdu', lostReasonLabel: 'Prix', suggestionDiffers: false })
  })

  it('une étape stockée inconnue est ignorée ; le parcours stocké l’emporte sur l’intention', () => {
    expect(dossierStage({ stored: { pipeline: 'individual', stage: 'zzz', stageAt: null, lostReason: null }, intent: 'explore_offer', evidence: noEvidence }).stage).toBeNull()
    const d = dossierStage({ stored: { pipeline: 'company', stage: 'contact', stageAt: null, lostReason: null }, intent: 'explore_offer', evidence: noEvidence })
    expect(d.pipeline).toBe('company')
    expect(d.evidence.map((e) => e.key)).toEqual(['intentKnown', 'companyQualified', 'companyLinked'])
  })
})

// ── Services ─────────────────────────

function seed(extra: Record<string, Record<string, unknown>[]> = {}) {
  return fakeDb({
    wa_conversations: [
      { id: CONV, name: 'Mme Ndong', phone: '24177000000', last_inbound_at: hours(-3), copilot_lock_at: null },
      { id: OTHER, name: null, phone: '24166000000', last_inbound_at: hours(-1) },
    ],
    collaborators: [
      { user_id: 'u2', full_name: 'Paul', role: 'collab', is_active: true },
      { user_id: 'u3', full_name: 'Ancien', role: 'collab', is_active: false },
    ],
    ...extra,
  })
}

const audit = (tables: Record<string, Record<string, unknown>[]>) => tables.wa_copilot_audit ?? []

describe('tâches', () => {
  it('créer une relance : enregistrée pour son auteur, journal sans brouillon ni intitulé', async () => {
    const { db, tables } = seed()
    const t = await createTask(CONV, { kind: 'follow_up', dueAt: hours(48), draft: 'Bonjour Mme Ndong', label: 'Relancer après devis' }, me, { db, now: NOW })
    expect(t).toMatchObject({ kind: 'follow_up', kindLabel: 'Relance', assigneeId: 'u1', assigneeName: 'Awa', status: 'open', bucket: 'later' })
    expect(tables.wa_copilot_tasks).toHaveLength(1)
    const entry = audit(tables)[0]
    expect(entry).toMatchObject({ action: 'task.create', conversation_id: CONV, details: { kind: 'follow_up', assignedToOther: false, dueInHours: 48 } })
    expect(JSON.stringify(entry)).not.toMatch(/Ndong|Relancer/)
  })

  it('confier à un collègue actif ; refuser un compte inactif ou inconnu', async () => {
    const { db } = seed()
    const t = await createTask(CONV, { kind: 'verification', dueAt: hours(2), assigneeId: 'u2' }, me, { db, now: NOW })
    expect(t.assigneeName).toBe('Paul')
    await expect(createTask(CONV, { kind: 'verification', dueAt: hours(2), assigneeId: 'u3' }, me, { db, now: NOW })).rejects.toMatchObject({ status: 400 })
    await expect(createTask(CONV, { kind: 'verification', dueAt: hours(2), assigneeId: 'zz' }, me, { db, now: NOW })).rejects.toBeInstanceOf(TaskError)
  })

  it('fermer une tâche une seule fois : la seconde fermeture répond 409', async () => {
    const { db, tables } = seed()
    const t = await createTask(CONV, { kind: 'appointment', dueAt: hours(3) }, me, { db, now: NOW })
    expect(await closeTask(t.id, 'done', me, { db, now: NOW })).toMatchObject({ status: 'done', closeReasonLabel: 'Faite' })
    await expect(closeTask(t.id, 'cancelled', me, { db, now: NOW })).rejects.toMatchObject({ status: 409 })
    await expect(closeTask('55555555-5555-4555-8555-555555555555', 'done', me, { db, now: NOW })).rejects.toMatchObject({ status: 404 })
    expect(audit(tables).map((a) => a.action)).toEqual(['task.create', 'task.done'])
  })

  it('une relance créée avant le dernier message du client est annulée à la lecture', async () => {
    const { db, tables } = seed({
      wa_copilot_tasks: [
        { id: 't1', conversation_id: CONV, kind: 'follow_up', due_at: hours(2), draft: 'x', status: 'open', created_at: hours(-10), assignee_id: 'u1' },
        { id: 't2', conversation_id: CONV, kind: 'follow_up', due_at: hours(2), draft: 'x', status: 'open', created_at: hours(-1), assignee_id: 'u1' },
        { id: 't3', conversation_id: CONV, kind: 'appointment', due_at: hours(2), status: 'open', created_at: hours(-10), assignee_id: 'u1' },
      ],
    })
    const list = await listConversationTasks(CONV, { db, now: NOW })
    expect(list.open.map((t) => t.id).sort()).toEqual(['t2', 't3'])
    expect(list.closed[0]).toMatchObject({ id: 't1', status: 'cancelled', closeReasonLabel: 'Le client a répondu' })
    expect(tables.wa_copilot_tasks.find((t) => t.id === 't1')).toMatchObject({ status: 'cancelled', closed_by: 'system' })
  })

  it('« Mes actions du jour » : en retard et aujourd’hui, les miennes, avec le nom du contact', async () => {
    const { db } = seed({
      wa_copilot_tasks: [
        { id: 'a', conversation_id: CONV, kind: 'verification', due_at: hours(-2), status: 'open', created_at: hours(-5), assignee_id: 'u1' },
        { id: 'b', conversation_id: OTHER, kind: 'appointment', due_at: hours(5), status: 'open', created_at: hours(-5), assignee_id: 'u1' },
        { id: 'c', conversation_id: CONV, kind: 'appointment', due_at: hours(30), status: 'open', created_at: hours(-5), assignee_id: 'u1' },
        { id: 'd', conversation_id: CONV, kind: 'appointment', due_at: hours(1), status: 'open', created_at: hours(-5), assignee_id: 'u2' },
        { id: 'e', conversation_id: CONV, kind: 'appointment', due_at: hours(1), status: 'done', created_at: hours(-5), assignee_id: 'u1' },
      ],
    })
    const mine = await listActions({ me, scope: 'mine' }, { db, now: NOW })
    expect(mine.items.map((i) => [i.id, i.bucket, i.conversationName])).toEqual([
      ['a', 'overdue', 'Mme Ndong'],
      ['b', 'today', '+24166000000'],
    ])
    expect(mine.counts).toEqual({ overdue: 1, today: 1, transfers: 0 })
    expect((await listActions({ me, scope: 'all' }, { db, now: NOW })).items.map((i) => i.id)).toEqual(['a', 'd', 'b'])
  })
})

describe('dossier', () => {
  const dossierDb = (extra: Record<string, Record<string, unknown>[]> = {}) =>
    seed({
      wa_copilot_fields: [{ conversation_id: CONV, kind: 'intent', key: 'intent', state: 'corrected', value: 'explore_offer' }],
      ...extra,
    })

  it('change l’étape quand la donnée minimale est là, et le journalise', async () => {
    const { db, tables } = dossierDb()
    const d = await setStage(CONV, { pipeline: 'individual', stage: 'interested' }, me, { db, now: NOW })
    expect(d).toMatchObject({ stage: 'interested', stageLabel: 'Intéressé', stageAt: FAKE_NOW })
    expect(tables.wa_conversations[0]).toMatchObject({ copilot_pipeline: 'individual', copilot_stage: 'interested', copilot_lost_reason: null })
    expect(audit(tables).at(-1)).toMatchObject({ action: 'stage.change', details: { pipeline: 'individual', from: null, to: 'interested', followsSuggestion: true } })
  })

  it('refuse « client » sans inscription payée, avec la raison ; l’accepte avec', async () => {
    const { db } = dossierDb()
    await expect(setStage(CONV, { pipeline: 'individual', stage: 'customer' }, me, { db, now: NOW })).rejects.toThrow('aucune inscription payée pour ce numéro')
    const paid = dossierDb({ fia_inscriptions: [{ telephone_whatsapp: '+24177000000', statut: 'payee' }] })
    const d = (await getDossier(CONV, { db: paid.db })) as DossierDto
    expect(d.suggested).toBe('customer')
    expect((await setStage(CONV, { pipeline: 'individual', stage: 'customer' }, me, { db: paid.db, now: NOW })).stage).toBe('customer')
  })

  it('« perdu » exige un motif ; une sélection envoyée prouve l’offre', async () => {
    const { db } = dossierDb({ wa_send_requests: [{ id: 'r1', conversation_id: CONV, kind: 'selection', status: 'sent' }] })
    await expect(setStage(CONV, { pipeline: 'individual', stage: 'lost' }, me, { db, now: NOW })).rejects.toBeInstanceOf(DossierError)
    expect((await setStage(CONV, { pipeline: 'individual', stage: 'lost', lostReason: 'price' }, me, { db, now: NOW })).lostReasonLabel).toBe('Prix')
    expect((await setStage(CONV, { pipeline: 'individual', stage: 'ready_to_buy' }, me, { db, now: NOW })).stage).toBe('ready_to_buy')
  })

  it('relier un dossier entreprise ouvre les étapes qui l’exigent', async () => {
    const { db, tables } = dossierDb({ company_profiles: [{ id: COMPANY, nom_entreprise: 'Sobraga' }] })
    await expect(setStage(CONV, { pipeline: 'company', stage: 'dossier_open' }, me, { db, now: NOW })).rejects.toThrow('reliée à aucun dossier')
    const d = await linkCompany(CONV, COMPANY, me, { db })
    expect(d.company).toEqual({ id: COMPANY, name: 'Sobraga' })
    expect((await setStage(CONV, { pipeline: 'company', stage: 'dossier_open' }, me, { db, now: NOW })).stage).toBe('dossier_open')
    expect(audit(tables).find((a) => a.action === 'company.link')?.details).toEqual({ linked: true })
    await expect(linkCompany(CONV, OTHER, me, { db })).rejects.toMatchObject({ status: 404 })
  })
})

// ── Routes ─────────────────────────

describe('routes', () => {
  const req = (body: unknown) => new NextRequest('http://x', { method: 'PUT', body: JSON.stringify(body) })
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

  beforeEach(() => {
    identity.getInboxIdentity.mockResolvedValue({ ...me, role: 'collab' })
  })

  it('refusent sans identité', async () => {
    identity.getInboxIdentity.mockResolvedValue(null)
    expect((await getActions(new NextRequest('http://x'))).status).toBe(403)
    expect((await putDossier(req({ action: 'stage' }), ctx(CONV))).status).toBe(403)
  })

  it('étape refusée → 400 avec la raison ; demande mal formée → 400', async () => {
    const { db } = seed({ wa_copilot_fields: [{ conversation_id: CONV, kind: 'intent', key: 'intent', state: 'corrected', value: 'explore_offer' }] })
    admin.createAdminClient.mockReturnValue(db)
    const res = await putDossier(req({ action: 'stage', pipeline: 'individual', stage: 'customer' }), ctx(CONV))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'aucune inscription payée pour ce numéro' })
    expect((await putDossier(req({ action: 'stage', pipeline: 'b2b', stage: 'x' }), ctx(CONV))).status).toBe(400)
  })

  it('créer puis fermer une tâche ; copilote coupé → 409 à la création', async () => {
    const { db, tables } = seed()
    admin.createAdminClient.mockReturnValue(db)
    const created = await postTask(
      new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ kind: 'verification', dueAt: new Date(Date.now() + 3600_000).toISOString() }) }),
      ctx(CONV),
    )
    expect(created.status).toBe(201)
    const { task } = await created.json()
    const closed = await putTask(req({ status: 'done' }), { params: Promise.resolve({ taskId: task.id }) })
    expect((await closed.json()).task.status).toBe('done')
    expect((await putTask(req({ status: 'done' }), { params: Promise.resolve({ taskId: task.id }) })).status).toBe(409)

    tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    const off = await postTask(new NextRequest('http://x', { method: 'POST', body: '{}' }), ctx(CONV))
    expect(off.status).toBe(409)
  })
})
