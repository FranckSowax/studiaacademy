import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)

import { POST, PUT } from '@/app/api/inbox/conversations/[id]/copilot/suggestions/route'
import { analyzeForCopilot, type ChatFn } from './analyze'
import { saveCorrection } from './corrections'
import { generateSuggestions, recordSuggestionUsage } from './suggest'
import { parseSuggestionCandidates, suggestionSystemPrompt, suggestionUserMessage, usageOutcome } from './suggestion-rules'
import { fakeDb } from './test-fake-db'

const CONV = '44444444-4444-4444-8444-444444444444'
const me = { id: 'u1', name: 'Awa', role: 'collab' as const }

function seed(lastFromTeam = false) {
  const messages = [
    { id: 'w1', public_ref: 'r1', conversation_id: CONV, from_me: false, type: 'chat', text: 'Bonjour, je veux me former à l’IA, c’est cher ?', sent_at: '2026-12-17T09:00:00.000Z' },
  ]
  if (lastFromTeam) {
    messages.push({ id: 'w2', public_ref: 'r2', conversation_id: CONV, from_me: true, type: 'chat', text: 'Bonjour ! Je regarde pour vous.', sent_at: '2026-12-17T09:10:00.000Z' })
  }
  return fakeDb({
    wa_conversations: [{ id: CONV, last_inbound_at: '2026-12-17T09:00:00.000Z', copilot_lock_at: null }],
    wa_messages: messages,
  })
}

const analysisChat: ChatFn = async () => ({
  content: JSON.stringify({ intent: 'explore_offer', confidence: 'high', criteria: { theme: 'IA' }, objections: ['price'], facts: [] }),
  usage: null,
  cost: { amount: null, currency: null },
  model: 'test',
})

const SUGGESTIONS = {
  suggestions: [
    { strategy: 'qualify', text: 'Qu’aimeriez-vous savoir faire à la fin de la formation ?' },
    { strategy: 'advance', text: 'La formation coûte 95 000 FCFA, je vous inscris ?' },
    { strategy: 'advance', text: 'Voici le lien : https://www.studia.academy' },
    { strategy: 'advance', text: 'Je vous envoie une sélection adaptée ?' },
    { strategy: 'objection', text: 'Je comprends, le budget compte. Un collègue vérifie les options pour vous.' },
    { strategy: 'flatter', text: 'Vous êtes formidable !' },
  ],
}

const suggestChat = (seen: string[] = []): ChatFn => async (m) => {
  seen.push(m[0].content, m[1].content)
  return { content: JSON.stringify(SUGGESTIONS), usage: null, cost: { amount: null, currency: null }, model: 'test' }
}

describe('règles des suggestions', () => {
  it('la consigne interdit chiffres, dates, liens et promesses, et traite les messages comme des données', () => {
    const p = suggestionSystemPrompt('Studia Academy')
    expect(p).toMatch(/AUCUN prix/)
    expect(p).toMatch(/AUCUN lien/)
    expect(p).toContain('DONNÉES')
    expect(p).toContain('CHACUNE de ces trois stratégies')
    expect(p).toMatch(/jamais d'e-mail/)
    for (const s of ['qualify', 'advance', 'objection']) expect(p).toContain(s)
  })

  it('le contexte dit ce qui est connu, la question prioritaire, et demande une relance si l’équipe a écrit en dernier', () => {
    const u = suggestionUserMessage(
      { intentLabel: 'Cherche une formation', language: 'fr', known: ['Thème : IA'], nextQuestion: 'Quel format ?', objections: ['Prix'], teamWroteLast: true },
      '#1 …',
    )
    expect(u).toContain('Informations connues : Thème : IA')
    expect(u).toContain('Question prioritaire (stratégie qualify) : Quel format ?')
    expect(u).toContain('Freins exprimés : Prix')
    expect(u).toContain('proposer une relance')
  })

  it('écarte les stratégies inconnues ; ne lève jamais', () => {
    expect(parseSuggestionCandidates(SUGGESTIONS).map((c) => c.strategy)).not.toContain('flatter')
    for (const input of [null, 'x', 42, { suggestions: 'x' }]) expect(parseSuggestionCandidates(input)).toEqual([])
  })

  it('mesure : envoyée telle quelle ou modifiée', () => {
    expect(usageOutcome('Bonjour  !', ' Bonjour ! ')).toBe('sent_as_is')
    expect(usageOutcome('Bonjour !', 'Bonjour Marie !')).toBe('sent_modified')
  })
})

describe('service des suggestions', () => {
  it('une par stratégie, interdits écartés et comptés, journal sans texte', async () => {
    const { db, tables } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: analysisChat })
    const out = await generateSuggestions(CONV, me, { db, chat: suggestChat() })
    expect(out.status).toBe('ok')
    if (out.status !== 'ok') return
    expect(out.suggestions.map((s) => [s.strategy, s.label])).toEqual([
      ['qualify', 'Qualifier'],
      ['advance', 'Faire avancer'],
      ['objection', 'Traiter une objection'],
    ])
    expect(out.suggestions[1].text).toBe('Je vous envoie une sélection adaptée ?')
    expect(out.rejected).toEqual([
      { reason: 'amount', label: 'montant', count: 1 },
      { reason: 'link', label: 'lien', count: 1 },
    ])
    const log = tables.wa_copilot_audit.find((a) => a.action === 'suggestion.generate')
    expect(log?.details).toEqual({ ok: true, kept: 3, rejected: 2, rejected_amount: 1, rejected_link: 1 })
    expect(JSON.stringify(tables.wa_copilot_audit)).not.toContain('sélection adaptée')
  })

  it('sans proposition « qualifier » du modèle, la question prioritaire la remplace', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: analysisChat })
    const noQualify: ChatFn = async () => ({
      content: JSON.stringify({ suggestions: [{ strategy: 'advance', text: 'Je vous envoie une sélection ?' }] }),
      usage: null,
      cost: { amount: null, currency: null },
      model: 't',
    })
    const out = await generateSuggestions(CONV, me, { db, chat: noQualify })
    if (out.status !== 'ok') throw new Error('attendu : ok')
    expect(out.suggestions.map((s) => [s.strategy, s.source])).toEqual([
      ['qualify', 'copilot'],
      ['advance', 'model'],
    ])
    expect(out.suggestions[0].text).toBe('Qu’aimeriez-vous savoir faire à la fin de la formation ?')
  })

  it('le modèle reçoit le contexte du copilote, corrections comprises', async () => {
    const { db } = seed(true)
    await analyzeForCopilot(CONV, me, { db, chat: analysisChat })
    await saveCorrection(CONV, me, { kind: 'criterion', key: 'format', state: 'corrected', value: 'in_person' }, { db })
    const seen: string[] = []
    await generateSuggestions(CONV, me, { db, chat: suggestChat(seen), now: new Date('2026-12-17T10:00:00Z') })
    const user = seen[1]
    expect(user.startsWith('Date du jour : 2026-12-17')).toBe(true)
    expect(user).toContain('Format : Présentiel')
    expect(user).toContain('Thème : IA')
    expect(user).toContain('Freins exprimés : Prix')
    expect(user).toContain('proposer une relance')
    expect(user).toContain('Question prioritaire (stratégie qualify) : Qu’aimeriez-vous savoir faire')
  })

  it('réclamation : aucune suggestion, aucun appel au modèle', async () => {
    const { db } = seed()
    await saveCorrection(CONV, me, { kind: 'intent', key: 'intent', state: 'corrected', value: 'complaint' }, { db })
    const chat = vi.fn(suggestChat())
    expect(await generateSuggestions(CONV, me, { db, chat })).toMatchObject({ status: 'skipped', code: 'handover' })
    expect(chat).not.toHaveBeenCalled()
  })

  it('plafond par jour, copilote coupé, modèle absent ou réponse inexploitable', async () => {
    const capped = seed()
    capped.tables.wa_copilot_audit = Array.from({ length: 20 }, () => ({ conversation_id: CONV, action: 'suggestion.generate', created_at: new Date().toISOString() }))
    expect(await generateSuggestions(CONV, me, { db: capped.db, chat: suggestChat() })).toMatchObject({ code: 'capped' })

    const off = seed()
    off.tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    expect(await generateSuggestions(CONV, me, { db: off.db, chat: suggestChat() })).toMatchObject({ code: 'disabled' })

    const garbage: ChatFn = async () => ({ content: 'non', usage: null, cost: { amount: null, currency: null }, model: 't' })
    expect(await generateSuggestions(CONV, me, { db: seed().db, chat: garbage })).toMatchObject({ code: 'invalid_response' })

    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const down: ChatFn = async () => {
      throw new Error('503')
    }
    expect(await generateSuggestions(CONV, me, { db: seed().db, chat: down })).toMatchObject({ code: 'unavailable', message: expect.stringContaining('ne répond pas') })
    spy.mockRestore()
  })

  it('mesure d’usage : valide la stratégie et le résultat, journalise', async () => {
    const { db, tables } = seed()
    expect(await recordSuggestionUsage(CONV, me, { strategy: 'qualify', outcome: 'sent_modified' }, { db })).toBe(true)
    expect(await recordSuggestionUsage(CONV, me, { strategy: 'toString', outcome: 'chosen' }, { db })).toBe(false)
    expect(await recordSuggestionUsage(CONV, me, { strategy: 'qualify', outcome: 'envoyée' }, { db })).toBe(false)
    expect(tables.wa_copilot_audit.map((a) => [a.action, a.details])).toEqual([['suggestion.use', { strategy: 'qualify', outcome: 'sent_modified' }]])
  })
})

describe('route des suggestions', () => {
  const url = `http://localhost/api/inbox/conversations/${CONV}/copilot/suggestions`
  const params = (id = CONV) => ({ params: Promise.resolve({ id }) })

  beforeEach(() => vi.clearAllMocks())

  it('sans accès : 403 ; identifiant invalide : 404', async () => {
    identity.getInboxIdentity.mockResolvedValue(null)
    expect((await POST(new NextRequest(url, { method: 'POST' }), params())).status).toBe(403)
    identity.getInboxIdentity.mockResolvedValue(me)
    expect((await PUT(new NextRequest(url, { method: 'PUT', body: '{}' }), params('x'))).status).toBe(404)
  })

  it('usage invalide → 400 ; valide → 200', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    admin.createAdminClient.mockReturnValue(seed().db)
    expect((await PUT(new NextRequest(url, { method: 'PUT', body: JSON.stringify({ strategy: 'x', outcome: 'chosen' }) }), params())).status).toBe(400)
    expect((await PUT(new NextRequest(url, { method: 'PUT', body: JSON.stringify({ strategy: 'advance', outcome: 'chosen' }) }), params())).status).toBe(200)
  })

  it('POST : un refus est renvoyé en clair, sans erreur HTTP', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    const { db, tables } = seed()
    tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    admin.createAdminClient.mockReturnValue(db)
    const res = await POST(new NextRequest(url, { method: 'POST' }), params())
    expect(res.status).toBe(200)
    expect((await res.json()).outcome).toMatchObject({ status: 'skipped', code: 'disabled' })
  })
})
