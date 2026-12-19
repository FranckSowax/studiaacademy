import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
const sender = vi.hoisted(() => ({ sendFromInbox: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)
vi.mock('@/lib/inbox/send', async (original) => ({ ...(await original<object>()), ...sender }))

import { POST as SEND } from '@/app/api/inbox/conversations/[id]/send/route'
import type { Offer } from '@/lib/inbox/offers-rules'
import { PENDING_STALE_MS, runOnce, SendInProgressError, SendRequestMismatchError } from '@/lib/inbox/send-requests'
import { analyzeForCopilot, type ChatFn } from './analyze'
import { EMPTY_CRITERIA } from './criteria'
import { saveCorrection } from './corrections'
import { getRecommendations } from './recommendations'
import { normalizeWords, rankOffers } from './recommend'
import { fakeDb } from './test-fake-db'

const CONV = '55555555-5555-4555-8555-555555555555'
const REQ = '66666666-6666-4666-8666-666666666666'
const me = { id: 'u1', name: 'Awa', role: 'collab' as const }
const NOW = new Date('2026-12-17T10:00:00Z')

const offer = (o: Partial<Offer> & Pick<Offer, 'key' | 'title' | 'group'>): Offer => ({
  source: o.group === 'evenement' ? 'evenement' : 'formation',
  id: o.key,
  subtitle: null,
  price: 50000,
  cover: null,
  url: `https://example.test/${o.key}`,
  ref: o.key,
  date: null,
  place: null,
  duration: null,
  category: null,
  ...o,
})

const CATALOG: Offer[] = [
  offer({ key: 'formation:a', title: 'IA : Les Bases', group: 'formation', category: 'Intelligence artificielle', price: 95000 }),
  offer({ key: 'formation:b', title: 'Excel avancé', group: 'formation', category: 'Bureautique', price: 40000 }),
  offer({ key: 'formation:c', title: 'IA pour la santé', group: 'metier', category: 'Santé', price: 60000 }),
  offer({ key: 'evenement:d', title: 'Atelier IA générative', group: 'evenement', date: '2027-01-15T09:00:00Z', place: 'Libreville', price: 25000 }),
  offer({ key: 'evenement:e', title: 'Masterclass IA', group: 'evenement', date: '2026-11-01T09:00:00Z', place: 'Libreville' }),
]

describe('classement des offres', () => {
  it('« intelligence artificielle » et « IA » sont le même mot', () => {
    expect(normalizeWords('Intelligence Artificielle !')).toBe('ia')
  })

  it('trois au plus, règles remplies visibles, offre demandée en tête', () => {
    const r = rankOffers(CATALOG, { ...EMPTY_CRITERIA, theme: 'intelligence artificielle', offerName: 'IA Les Bases' }, NOW)
    expect(r.length).toBeLessThanOrEqual(3)
    expect(r[0].offer.key).toBe('formation:a')
    expect(r[0].matched.map((m) => m.label)).toEqual(['Offre demandée', 'Thème'])
    expect(r[0].score).toBe(65)
    expect(r.map((x) => x.offer.key)).not.toContain('formation:b')
  })

  it('le format filtre strictement ; un événement passé n’est jamais proposé', () => {
    const online = rankOffers(CATALOG, { ...EMPTY_CRITERIA, format: 'online', theme: 'IA' }, NOW)
    expect(online.every((x) => x.offer.group !== 'evenement')).toBe(true)
    const inPerson = rankOffers(CATALOG, { ...EMPTY_CRITERIA, format: 'in_person', theme: 'IA' }, NOW)
    expect(inPerson.map((x) => x.offer.key)).toEqual(['evenement:d'])
  })

  it('les écarts sont dits : budget, période, ville', () => {
    const r = rankOffers(CATALOG, { ...EMPTY_CRITERIA, theme: 'IA', budgetMax: 50000, period: '2027-02', city: 'Port-Gentil' }, NOW)
    const atelier = r.find((x) => x.offer.key === 'evenement:d')
    expect(atelier?.gaps).toEqual(['pas à la période souhaitée', 'pas à Port-Gentil'])
    expect(r.find((x) => x.offer.key === 'formation:a')?.gaps).toEqual(['au-dessus du budget annoncé'])
  })

  it('aucune règle remplie → aucune recommandation', () => {
    expect(rankOffers(CATALOG, { ...EMPTY_CRITERIA, theme: 'plomberie' }, NOW)).toEqual([])
  })

  it('sujet connu : une offre hors sujet n’est pas proposée pour son seul budget', () => {
    const r = rankOffers(CATALOG, { ...EMPTY_CRITERIA, theme: 'IA', budgetMax: 45000 }, NOW)
    expect(r.map((x) => x.offer.key)).not.toContain('formation:b')
    // Sans sujet connu, le budget seul suffit à proposer.
    expect(rankOffers(CATALOG, { ...EMPTY_CRITERIA, budgetMax: 45000 }, NOW).map((x) => x.offer.key)).toContain('formation:b')
  })
})

describe('recommandations d’une conversation', () => {
  const seed = () =>
    fakeDb({
      wa_conversations: [{ id: CONV, last_inbound_at: '2026-12-17T09:00:00.000Z', copilot_lock_at: null }],
      wa_messages: [{ id: 'w1', public_ref: 'r1', conversation_id: CONV, from_me: false, type: 'chat', text: 'Une formation IA en ligne', sent_at: '2026-12-17T09:00:00.000Z' }],
    })
  const chat = (intent: string): ChatFn => async () => ({
    content: JSON.stringify({ intent, confidence: 'high', criteria: { theme: 'IA', format: 'online' } }),
    usage: null,
    cost: { amount: null, currency: null },
    model: 't',
  })

  it('utilise les critères du panneau, corrections comprises, et compose la fiche côté système', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: chat('explore_offer') })
    await saveCorrection(CONV, me, { kind: 'criterion', key: 'budgetMax', state: 'corrected', value: 70000 }, { db })
    const r = await getRecommendations(CONV, { db, offers: async () => CATALOG, now: NOW })
    if (r.status !== 'ok') throw new Error('attendu : ok')
    expect(r.items.map((i) => i.key)).toEqual(['formation:c', 'formation:a'])
    expect(r.items[0]).toMatchObject({ groupLabel: 'Upgrade Métier (en ligne)', freshness: 'formation publiée au catalogue' })
    expect(r.items[1].gaps).toEqual(['au-dessus du budget annoncé'])
    expect(r.items[1].presentation).toContain('IA : Les Bases')
    expect(r.items[1].presentation).toContain('https://example.test/formation:a')
    expect(r.rules.map((x) => x.weight).reduce((a, b) => a + b, 0)).toBe(100)
  })

  it('rien pour une intention sans catalogue', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: chat('partnership') })
    expect(await getRecommendations(CONV, { db, offers: async () => CATALOG, now: NOW })).toMatchObject({ status: 'skipped' })
  })
})

describe('envoi idempotent', () => {
  const input = { requestId: REQ, conversationId: CONV, kind: 'text' as const, actorId: 'u1' }
  const db = () => fakeDb({}, { wa_send_requests: 'request_id' })

  it('une même demande ne part qu’une fois ; le rejeu rend la référence gardée', async () => {
    const { db: d, tables } = db()
    const send = vi.fn(async () => ({ sent: 3, body: 'texte' }))
    const first = await runOnce(input, send, { db: d, ref: (v) => ({ sent: v.sent }) })
    const again = await runOnce(input, send, { db: d, ref: (v) => ({ sent: v.sent }) })
    expect(send).toHaveBeenCalledTimes(1)
    expect(first).toMatchObject({ replayed: false })
    expect(again).toEqual({ replayed: true, result: { sent: 3 } })
    expect(tables.wa_send_requests[0]).toMatchObject({ status: 'sent', result: { sent: 3 } })
    expect(JSON.stringify(tables.wa_send_requests)).not.toContain('texte')
  })

  it('en cours : refus ; interrompue depuis plus de 2 min : nouvel essai', async () => {
    const { db: d, tables } = db()
    tables.wa_send_requests = [{ request_id: REQ, conversation_id: CONV, kind: 'text', status: 'pending', updated_at: NOW.toISOString() }]
    await expect(runOnce(input, async () => 1, { db: d, now: NOW })).rejects.toBeInstanceOf(SendInProgressError)
    const later = new Date(NOW.getTime() + PENDING_STALE_MS + 1000)
    expect(await runOnce(input, async () => 1, { db: d, now: later })).toEqual({ replayed: false, value: 1 })
  })

  it('échouée : marquée, puis un nouvel essai repart', async () => {
    const { db: d, tables } = db()
    await expect(runOnce(input, async () => Promise.reject(new Error('WAHA')), { db: d })).rejects.toThrow('WAHA')
    expect(tables.wa_send_requests[0].status).toBe('failed')
    expect(await runOnce(input, async () => 'ok', { db: d })).toEqual({ replayed: false, value: 'ok' })
    expect(tables.wa_send_requests[0].status).toBe('sent')
  })

  it('table absente (migration pas encore appliquée) : l’envoi part quand même', async () => {
    const missing = { from: () => ({ insert: async () => ({ error: { code: 'PGRST205' } }) }) } as never
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await runOnce(input, async () => 'parti', { db: missing })).toEqual({ replayed: false, value: 'parti' })
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('identifiant mal formé ou réutilisé ailleurs : refus ; sans identifiant : envoi direct', async () => {
    const { db: d } = db()
    await expect(runOnce({ ...input, requestId: 'x' }, async () => 1, { db: d })).rejects.toBeInstanceOf(SendRequestMismatchError)
    await runOnce(input, async () => 1, { db: d })
    await expect(runOnce({ ...input, kind: 'cover' }, async () => 1, { db: d })).rejects.toBeInstanceOf(SendRequestMismatchError)
    expect(await runOnce({ ...input, requestId: null }, async () => 7, { db: d })).toEqual({ replayed: false, value: 7 })
  })
})

describe('route d’envoi', () => {
  const url = `http://localhost/api/inbox/conversations/${CONV}/send`
  const post = (body: unknown) => SEND(new NextRequest(url, { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id: CONV }) })

  beforeEach(() => {
    vi.clearAllMocks()
    identity.getInboxIdentity.mockResolvedValue(me)
    admin.createAdminClient.mockReturnValue(fakeDb({}, { wa_send_requests: 'request_id' }).db)
    sender.sendFromInbox.mockResolvedValue({ ref: 'm1', text: 'Bonjour' })
  })

  it('un double envoi de la même demande ne part qu’une fois', async () => {
    const a = await post({ kind: 'text', text: 'Bonjour', requestId: REQ })
    const b = await post({ kind: 'text', text: 'Bonjour', requestId: REQ })
    expect(sender.sendFromInbox).toHaveBeenCalledTimes(1)
    expect(await a.json()).toMatchObject({ ok: true, message: { ref: 'm1' } })
    expect(await b.json()).toEqual({ ok: true, replayed: true, message: null })
  })

  it('identifiant mal formé → 400, rien n’est envoyé', async () => {
    const res = await post({ kind: 'text', text: 'Bonjour', requestId: 'pas-un-uuid' })
    expect(res.status).toBe(400)
    expect(sender.sendFromInbox).not.toHaveBeenCalled()
  })
})
