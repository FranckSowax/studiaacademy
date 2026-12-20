import { beforeEach, describe, expect, it, vi } from 'vitest'

const wa = vi.hoisted(() => ({ markChatSeen: vi.fn(async () => undefined), sendTextToChat: vi.fn() }))
const send = vi.hoisted(() => ({ recordSentMessage: vi.fn(async () => 'out') }))
const offers = vi.hoisted(() => ({
  loadOffers: vi.fn(async () => [{ key: 'formation:1', group: 'formation', title: 'IA au bureau', subtitle: null, category: 'IA' }]),
  sendOffersFromInbox: vi.fn(),
}))
const panel = vi.hoisted(() => ({ getCopilotPanel: vi.fn(async () => { throw new Error('pas d’analyse') }) }))
vi.mock('@/lib/whatsapp', () => wa)
vi.mock('@/lib/inbox/send', () => send)
vi.mock('@/lib/inbox/offers', () => offers)
vi.mock('@/lib/copilot/panel-state', () => panel)
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

import { fakeDb } from '@/lib/copilot/test-fake-db'
import { forbiddenReason } from '@/lib/copilot/reply-strategies'
import { HANDOVER_TEXT, jadeSystemPrompt, jadeUserMessage, RYTHME_EN_LIGNE, STUDIA_LIVE_AVANTAGES } from './prompt'
import { handoverText, jadeForcedOff, parseJadeDecision, turnSkipReason, type ThreadLine } from './rules'
import { jadeOnClientMessage } from './service'

const NOW = new Date('2026-12-20T15:00:00.000Z')
const line = (id: string, fromMe: boolean, minutesAgo: number, text: string | null = 'Bonjour', sentBy: string | null = null): ThreadLine => ({
  id,
  fromMe,
  sentBy,
  text,
  sentAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
})
const base = { messageId: 'c2', now: NOW, quietHours: 24, lastHandoverAt: null, stopped: false, repliesToday: 0, maxRepliesPerDay: 40 }

describe('Jade — quand répondre', () => {
  it('répond au dernier message du client', () => {
    expect(turnSkipReason({ ...base, lines: [line('c1', false, 3), line('c2', false, 1)] })).toBeNull()
  })
  it('se tait sur un message qui n’est plus le dernier', () => {
    expect(turnSkipReason({ ...base, messageId: 'c1', lines: [line('c1', false, 3), line('c2', false, 1)] })).toBe('not_latest')
  })
  it('se tait si un humain de l’équipe a écrit récemment', () => {
    const lines = [line('h', true, 60, 'Je regarde', 'user-uuid'), line('c2', false, 1)]
    expect(turnSkipReason({ ...base, lines })).toBe('human_active')
    // un message envoyé depuis le téléphone (sans auteur) compte aussi
    expect(turnSkipReason({ ...base, lines: [line('h', true, 60, 'ok', null), line('c2', false, 1)] })).toBe('human_active')
  })
  it('reprend après le délai de silence, et n’est pas gênée par ses propres messages', () => {
    expect(turnSkipReason({ ...base, lines: [line('h', true, 26 * 60, 'ok', 'user-uuid'), line('c2', false, 1)] })).toBeNull()
    expect(turnSkipReason({ ...base, lines: [line('j', true, 5, 'Bonjour !', 'jade'), line('c2', false, 1, 'Je suis comptable')] })).toBeNull()
  })
  it('se tait après un passage de main récent, un STOP, un vocal, une politesse, le plafond', () => {
    const lines = [line('j', true, 5, 'Voici', 'jade'), line('c2', false, 1, 'Merci')]
    expect(turnSkipReason({ ...base, lines, lastHandoverAt: NOW.toISOString() })).toBe('handed_over')
    expect(turnSkipReason({ ...base, lines, stopped: true })).toBe('stopped')
    expect(turnSkipReason({ ...base, lines: [line('c2', false, 1, null)] })).toBe('no_text')
    expect(turnSkipReason({ ...base, lines })).toBe('politeness')
    expect(turnSkipReason({ ...base, lines: [line('c2', false, 1)], repliesToday: 40 })).toBe('capped')
  })
})

describe('Jade — lecture de la réponse du modèle', () => {
  it('lit les quatre actions', () => {
    expect(parseJadeDecision({ action: 'reply', text: 'Voici.', offers: ['formation:1', 'formation:1', 3] })).toEqual({ action: 'reply', text: 'Voici.', offers: ['formation:1'] })
    expect(parseJadeDecision({ action: 'handover', text: 'Je transmets.', reason: 'paiement' })).toMatchObject({ action: 'handover', reason: 'paiement' })
    expect(parseJadeDecision({ action: 'stop', text: 'C’est noté.' })).toMatchObject({ action: 'stop' })
    expect(parseJadeDecision({ action: 'none' })).toEqual({ action: 'none' })
  })
  it('passe la main quand la réponse est illisible', () => {
    expect(parseJadeDecision(null)).toMatchObject({ action: 'handover', reason: 'incertain' })
    expect(parseJadeDecision({ action: 'vendre' })).toMatchObject({ action: 'handover' })
  })
  it('la phrase de passage de main par défaut passe le filtre ; un texte interdit est remplacé', () => {
    expect(forbiddenReason(HANDOVER_TEXT)).toBeNull()
    expect(handoverText('Votre remboursement est en cours')).toBe(HANDOVER_TEXT)
  })
  it('arrêt d’urgence par variable d’environnement', () => {
    expect(jadeForcedOff({ JADE_DISABLED: 'true' })).toBe(true)
    expect(jadeForcedOff({})).toBe(false)
  })
})

describe('Jade — consigne', () => {
  it('ne contient aucun passage à compléter ni interdit du filtre dans ses exemples', () => {
    const prompt = jadeSystemPrompt('Studia Academy')
    expect(prompt).not.toMatch(/à compléter/i)
    expect(prompt).toContain('"action"')
  })
  it('les avantages de Studia Live et le rythme passent le filtre (Jade peut les reprendre)', () => {
    for (const a of [...STUDIA_LIVE_AVANTAGES, RYTHME_EN_LIGNE ?? '']) expect(forbiddenReason(a)).toBeNull()
    expect(jadeSystemPrompt('Studia Academy')).toContain('fiche de révision')
  })
  it('donne le catalogue sans prix', () => {
    const msg = jadeUserMessage(null, [{ key: 'formation:1', group: 'formation', title: 'IA au bureau', subtitle: null }], '#1 [Client] Bonjour')
    expect(msg).toContain('formation:1 | Formation en ligne | IA au bureau')
  })
})

describe('Jade — de bout en bout (fausse base)', () => {
  const chat = (json: unknown) => vi.fn(async () => ({ content: JSON.stringify(json), usage: null, cost: { amount: null, currency: null }, model: 'test' }))
  const setup = () => {
    const { db, tables } = fakeDb({
      wa_settings: [],
      wa_copilot_audit: [],
      wa_conversations: [{ id: 'conv', chat_id: '241@c.us', status: 'open', unread_count: 1 }],
      wa_messages: [
        { id: 'c2', public_ref: 'r2', conversation_id: 'conv', from_me: false, sent_by: null, type: 'chat', text: 'C’est combien la formation IA ?', sent_at: '2026-12-20T14:59:00.000Z' },
      ],
    })
    return { db, tables }
  }
  const deps = (db: never, json: unknown) => ({ db, chat: chat(json), now: () => NOW, wait: async () => undefined, sendText: vi.fn(async () => ({})), sendOffers: vi.fn(async () => undefined) })

  beforeEach(() => vi.clearAllMocks())

  it('répond, envoie la fiche demandée et journalise', async () => {
    const { db, tables } = setup()
    const d = deps(db, { action: 'reply', text: 'Voici la fiche.', offers: ['formation:1', 'formation:inconnue'] })
    expect(await jadeOnClientMessage('conv', 'c2', d)).toEqual({ status: 'replied', offers: 1 })
    expect(d.sendText).toHaveBeenCalledWith('241@c.us', 'Voici la fiche.')
    expect(d.sendOffers).toHaveBeenCalledWith('conv', ['formation:1'])
    expect(send.recordSentMessage).toHaveBeenCalledWith({}, expect.objectContaining({ id: 'jade' }))
    expect(tables.wa_copilot_audit.map((a) => a.action)).toEqual(['jade.reply'])
  })

  it('n’envoie jamais un prix : passe la main et rend la conversation à l’équipe', async () => {
    const { db, tables } = setup()
    tables.wa_conversations[0].status = 'replied'
    const d = deps(db, { action: 'reply', text: 'Elle coûte 75 000 FCFA.', offers: [] })
    expect(await jadeOnClientMessage('conv', 'c2', d)).toEqual({ status: 'handover', reason: 'filtre' })
    expect(d.sendText).toHaveBeenCalledWith('241@c.us', HANDOVER_TEXT)
    expect(tables.wa_conversations[0].status).toBe('open')
    expect(tables.wa_copilot_audit.map((a) => a.action)).toEqual(['jade.blocked', 'jade.handover'])
  })

  it('coupée par les réglages : ne fait rien', async () => {
    const { db, tables } = setup()
    tables.wa_settings.push({ key: 'copilot_settings', value: { jadeEnabled: false } })
    const d = deps(db, { action: 'reply', text: 'Bonjour', offers: [] })
    expect(await jadeOnClientMessage('conv', 'c2', d)).toEqual({ status: 'skipped', reason: 'disabled' })
    expect(d.chat).not.toHaveBeenCalled()
  })

  it('STOP : confirme puis se tait pour de bon', async () => {
    const { db, tables } = setup()
    const d = deps(db, { action: 'stop', text: 'C’est noté, vous ne recevrez plus de message.' })
    expect(await jadeOnClientMessage('conv', 'c2', d)).toEqual({ status: 'stop' })
    tables.wa_messages.push({ id: 'c3', public_ref: 'r3', conversation_id: 'conv', from_me: false, sent_by: null, type: 'chat', text: 'Encore là ?', sent_at: '2026-12-20T14:59:30.000Z' })
    expect(await jadeOnClientMessage('conv', 'c3', d)).toEqual({ status: 'skipped', reason: 'stopped' })
  })
})
