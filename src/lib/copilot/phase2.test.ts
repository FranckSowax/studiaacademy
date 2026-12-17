import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const identity = vi.hoisted(() => ({ getInboxIdentity: vi.fn() }))
const admin = vi.hoisted(() => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/inbox/identity', () => identity)
vi.mock('@/lib/supabase/admin', () => admin)

import { GET, POST } from '@/app/api/inbox/conversations/[id]/copilot/route'
import { analysisNeed, buildNumberedDialogue, copilotSystemPrompt, readStoredAnalysis, validateCopilotAnalysis } from './analysis-rules'
import { analyzeForCopilot, copilotMaxTokens, ModelNotConfiguredError, type ChatFn } from './analyze'
import { panelPlan } from './panel-plan'
import { getCopilotPanel, type CopilotPanelDto } from './panel-state'
import { qualificationStatus } from './qualification'
import { COPILOT_SCHEMA_VERSION } from './taxonomy'

// ── Fausse base : le sous-ensemble de PostgREST utilisé par le copilote ──

type Row = Record<string, unknown>

function fakeDb(tables: Record<string, Row[]> = {}) {
  const t = (name: string) => (tables[name] ??= [])
  const from = (name: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let patch: Row | null = null
    let countOnly = false
    let sort: { col: string; asc: boolean } | null = null
    let max = Infinity
    const rows = () => {
      let out = t(name).filter((r) => filters.every((f) => f(r)))
      if (sort) {
        const { col, asc } = sort
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1))
      }
      return out.slice(0, max)
    }
    const q = {
      select: (_cols?: string, opts?: { count?: string; head?: boolean }) => ((countOnly = !!opts?.head), q),
      eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), q),
      gte: (col: string, val: string) => (filters.push((r) => String(r[col]) >= val), q),
      not: (col: string) => (filters.push((r) => r[col] != null), q),
      or: (expr: string) => {
        const cutoff = /lt\."([^"]+)"/.exec(expr)?.[1] ?? ''
        filters.push((r) => r.copilot_lock_at == null || String(r.copilot_lock_at) < cutoff)
        return q
      },
      order: (col: string, o?: { ascending?: boolean }) => ((sort = { col, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((max = n), q),
      update: (p: Row) => ((patch = p), q),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => void) => {
        const found = rows()
        if (patch) for (const r of found) Object.assign(r, patch)
        resolve(countOnly ? { count: found.length, data: null, error: null } : { data: found, error: null })
      },
      upsert: async (row: Row, opts?: { onConflict?: string }) => {
        const key = opts?.onConflict ?? 'key'
        const i = t(name).findIndex((r) => r[key] === row[key])
        const stamped = { ...row, updated_at: '2026-12-17T10:00:00.000Z' }
        if (i >= 0) t(name)[i] = stamped
        else t(name).push(stamped)
        return { error: null }
      },
      insert: async (row: Row) => (t(name).push({ ...row, created_at: '2026-12-17T10:00:00.000Z' }), { error: null }),
    }
    return q
  }
  return { db: { from } as never, tables }
}

const CONV = '11111111-1111-4111-8111-111111111111'
const me = { id: 'u1', name: 'Awa', role: 'collab' as const }

function seed() {
  return fakeDb({
    wa_conversations: [{ id: CONV, last_inbound_at: '2026-12-17T09:05:00.000Z', copilot_lock_at: null }],
    wa_messages: [
      { id: 'w1', public_ref: 'r1', conversation_id: CONV, from_me: false, type: 'chat', text: 'Bonjour, je suis comptable', sent_at: '2026-12-17T09:00:00.000Z' },
      { id: 'w2', public_ref: 'r2', conversation_id: CONV, from_me: true, type: 'chat', text: 'Bonjour ! Que cherchez-vous ?', sent_at: '2026-12-17T09:02:00.000Z' },
      { id: 'w3', public_ref: 'r3', conversation_id: CONV, from_me: false, type: 'chat', text: 'Une formation IA en ligne, mon mail est a@b.ga', sent_at: '2026-12-17T09:05:00.000Z' },
    ],
  })
}

const MODEL_JSON = JSON.stringify({
  intent: 'explore_offer',
  secondary_intents: ['explore_offer', 'payment'],
  confidence: 'high',
  language: 'FR',
  evidence: [3, 3, 9],
  criteria: { format: 'online', theme: 'intelligence artificielle', offer_name: null },
  facts: [
    { key: 'job', value: 'comptable', source: 1, certain: true },
    { key: 'goal', value: 'inventé par l’équipe', source: 2, certain: true },
  ],
  objections: ['price', 'nimporte'],
  summary: 'Cherche une formation IA en ligne.',
})

const okChat: ChatFn = async () => ({ content: MODEL_JSON, usage: { promptTokens: 900, completionTokens: 200 }, cost: { amount: 0.0012, currency: 'crédits' }, model: 'openrouter:test' })

describe('dialogue numéroté', () => {
  it('numérote du plus ancien au plus récent, masque les données personnelles, décrit les médias', () => {
    const d = buildNumberedDialogue(
      [
        { ref: 'b', fromMe: true, type: 'image', text: null, sentAt: '2026-12-17T09:02:00Z' },
        { ref: 'a', fromMe: false, type: 'chat', text: 'Mon numéro : +241 07 67 01 58', sentAt: '2026-12-17T09:00:00Z' },
      ],
      40,
    )
    expect(d.lineRefs).toEqual(['a', 'b'])
    expect(d.lineFromMe).toEqual([false, true])
    expect(d.text).toMatch(/^#1 \[Client · .+\] Mon numéro : \[téléphone\]\n#2 \[Équipe · .+\] \[photo\]$/)
  })

  it('ne garde que les derniers messages', () => {
    const msgs = Array.from({ length: 5 }, (_, i) => ({ ref: `r${i}`, fromMe: false, type: 'chat', text: `m${i}`, sentAt: `2026-12-17T09:0${i}:00Z` }))
    expect(buildNumberedDialogue(msgs, 2).lineRefs).toEqual(['r3', 'r4'])
  })

  it('la consigne cite chaque intention et traite les messages comme des données', () => {
    const p = copilotSystemPrompt()
    expect(p).toContain('explore_offer')
    expect(p).toContain('uncertain')
    expect(p).toContain('DONNÉE')
    expect(p).toContain('offer_name')
  })
})

describe('relecture de l’analyse', () => {
  const refs = ['r1', 'r2', 'r3']
  const fromMe = [false, true, false]

  it('traduit les lignes en références, ne garde que les faits dits par le client', () => {
    const a = validateCopilotAnalysis(JSON.parse(MODEL_JSON), refs, fromMe)
    expect(a.intent).toBe('explore_offer')
    expect(a.secondaryIntents).toEqual(['payment'])
    expect(a.language).toBe('fr')
    expect(a.evidenceRefs).toEqual(['r3'])
    expect(a.facts).toEqual([{ key: 'job', value: 'comptable', certain: true, sourceRef: 'r1' }])
    expect(a.objections).toEqual(['price'])
    expect(a.criteria.format).toBe('online')
  })

  it('intention inconnue → incertaine, confiance faible, sans critère', () => {
    const a = validateCopilotAnalysis({ intent: 'acheter', confidence: 'high', criteria: { format: 'online' } }, refs, fromMe)
    expect(a).toMatchObject({ intent: 'uncertain', confidence: 'low' })
    expect(a.criteria.format).toBeNull()
  })

  it('un partenariat ne porte aucun critère ; une entreprise est « en entreprise » par défaut', () => {
    expect(validateCopilotAnalysis({ intent: 'partnership', criteria: { theme: 'IA' } }, refs, fromMe).criteria.theme).toBeNull()
    expect(validateCopilotAnalysis({ intent: 'company', criteria: {} }, refs, fromMe).criteria.format).toBe('company')
  })

  it('n’importe quelle entrée donne une analyse bien formée', () => {
    for (const input of [null, 42, 'x', [], { facts: 'x', evidence: 'x' }]) {
      expect(() => validateCopilotAnalysis(input, refs, fromMe)).not.toThrow()
      expect(validateCopilotAnalysis(input, refs, fromMe).intent).toBe('uncertain')
    }
  })

  it('relit une analyse stockée, même abîmée', () => {
    const stored = validateCopilotAnalysis(JSON.parse(MODEL_JSON), refs, fromMe)
    expect(readStoredAnalysis(JSON.parse(JSON.stringify(stored)))).toEqual(stored)
    expect(readStoredAnalysis({ intent: 'x', facts: [{ key: 'job', value: 'a', sourceRef: '../../etc' }] }).facts).toEqual([])
  })
})

describe('quand analyser', () => {
  const stored = { schemaVersion: COPILOT_SCHEMA_VERSION, analyzedAt: '2026-12-17T10:00:00Z' }
  it('jamais sans message du client', () => {
    expect(analysisNeed({ inboundCount: 0, stored: null, lastInboundAt: null })).toBeNull()
  })
  it('aucune analyse, ancien format, nouveau message', () => {
    expect(analysisNeed({ inboundCount: 1, stored: null, lastInboundAt: null })).toBe('missing')
    expect(analysisNeed({ inboundCount: 1, stored: { ...stored, schemaVersion: 0 }, lastInboundAt: null })).toBe('outdated')
    expect(analysisNeed({ inboundCount: 1, stored, lastInboundAt: '2026-12-17T10:05:00Z' })).toBe('new_message')
    expect(analysisNeed({ inboundCount: 1, stored, lastInboundAt: '2026-12-17T09:55:00Z' })).toBeNull()
  })
})

describe('plan d’écran', () => {
  const plan = (intent: Parameters<typeof panelPlan>[0]['intent'], known: (k: string) => boolean, offerKnown = false) =>
    panelPlan({ intent, qualification: qualificationStatus({ intent, format: null, isKnown: (_, k) => known(k) }), offerKnown }).map(
      (s) => `${s.id}:${s.state}`,
    )

  it('une recherche sans assez d’informations montre les questions, pas encore les offres', () => {
    expect(plan('explore_offer', () => false)).toEqual(['qualification:needs_info', 'offers:needs_info', 'explore:info'])
  })

  it('une offre identifiée rend les offres prêtes', () => {
    expect(plan('specific_offer', (k) => k === 'offerName', true)).toContain('offers:ready')
  })

  it('un partenariat ne montre ni offres ni panier', () => {
    expect(plan('partnership', () => false)).toEqual(['qualification:needs_info', 'explore:info'])
  })

  it('une réclamation commence par le passage de main', () => {
    expect(plan('complaint', () => false)[0]).toBe('handover:info')
  })

  it('l’exploration libre reste toujours disponible', () => {
    for (const intent of ['uncertain', 'company', 'payment', 'off_catalog'] as const) expect(plan(intent, () => false).at(-1)).toBe('explore:info')
  })
})

describe('service d’analyse', () => {
  it('analyse, enregistre, copie l’intention, journalise sans contenu, libère le verrou', async () => {
    const { db, tables } = seed()
    expect(await analyzeForCopilot(CONV, me, { db, chat: okChat })).toEqual({ status: 'analyzed' })
    const row = tables.wa_copilot_analyses[0]
    expect(row).toMatchObject({ conversation_id: CONV, schema_version: COPILOT_SCHEMA_VERSION, model: 'openrouter:test', analyzed_message_id: 'r3', cost_amount: 0.0012 })
    expect((row.result as { facts: unknown[] }).facts).toHaveLength(1)
    expect(tables.wa_conversations[0]).toMatchObject({ copilot_intent: 'explore_offer', copilot_lock_at: null })
    expect(tables.wa_copilot_audit).toEqual([
      expect.objectContaining({ action: 'analysis.run', conversation_id: CONV, details: { ok: true, intent: 'explore_offer', confidence: 'high', facts: 1 } }),
    ])
  })

  it('le modèle ne reçoit ni identifiant ni e-mail, mais la date du jour', async () => {
    const { db } = seed()
    let sent = ''
    await analyzeForCopilot(CONV, me, { db, chat: async (m) => ((sent = m[1].content), okChat(m)), now: new Date('2026-12-17T08:00:00Z') })
    expect(sent).not.toMatch(/r1|w1|a@b\.ga/)
    expect(sent).toContain('[email]')
    expect(sent.startsWith('Date du jour : 2026-12-17\n\n#1 [Client')).toBe(true)
  })

  it('plafond de jetons du copilote : 6000 par défaut, borné', () => {
    expect(copilotMaxTokens({})).toBe(6000)
    expect(copilotMaxTokens({ INBOX_COPILOT_MAX_TOKENS: '8000' })).toBe(8000)
    expect(copilotMaxTokens({ INBOX_COPILOT_MAX_TOKENS: '50' })).toBe(6000)
  })

  it('distingue modèle non configuré, indisponible et réponse inexploitable', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const notConfigured: ChatFn = async () => {
      throw new ModelNotConfiguredError('x')
    }
    const down: ChatFn = async () => {
      throw new Error('503')
    }
    const garbage: ChatFn = async () => ({ content: 'désolé', usage: null, cost: { amount: null, currency: null }, model: 'm' })
    expect(await analyzeForCopilot(CONV, me, { db: seed().db, chat: notConfigured })).toEqual({ status: 'skipped', code: 'not_configured' })
    expect(await analyzeForCopilot(CONV, me, { db: seed().db, chat: down })).toEqual({ status: 'skipped', code: 'unavailable' })
    const g = seed()
    expect(await analyzeForCopilot(CONV, me, { db: g.db, chat: garbage })).toEqual({ status: 'skipped', code: 'invalid_response' })
    expect(g.tables.wa_copilot_analyses ?? []).toEqual([])
    expect(g.tables.wa_conversations[0].copilot_lock_at).toBeNull()
    spy.mockRestore()
  })

  it('refuse pendant une analyse en cours, au-delà du plafond, ou sans message du client', async () => {
    const locked = seed()
    locked.tables.wa_conversations[0].copilot_lock_at = new Date().toISOString()
    expect(await analyzeForCopilot(CONV, me, { db: locked.db, chat: okChat })).toEqual({ status: 'skipped', code: 'locked' })

    const capped = seed()
    capped.tables.wa_copilot_audit = Array.from({ length: 6 }, () => ({ conversation_id: CONV, action: 'analysis.run', created_at: new Date().toISOString() }))
    expect(await analyzeForCopilot(CONV, me, { db: capped.db, chat: okChat })).toEqual({ status: 'skipped', code: 'capped' })

    const silent = seed()
    silent.tables.wa_messages = silent.tables.wa_messages.filter((m) => m.from_me)
    expect(await analyzeForCopilot(CONV, me, { db: silent.db, chat: okChat })).toEqual({ status: 'skipped', code: 'no_client_message' })
  })

  it('copilote coupé : aucun appel au modèle', async () => {
    const { db, tables } = seed()
    tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    const chat = vi.fn(okChat)
    expect(await analyzeForCopilot(CONV, me, { db, chat })).toEqual({ status: 'skipped', code: 'disabled' })
    expect(chat).not.toHaveBeenCalled()
  })
})

describe('état du panneau', () => {
  it('sans analyse : intention v1 en repli, analyse demandée', async () => {
    const { db, tables } = seed()
    tables.wa_conversation_analyses = [{ conversation_id: CONV, result: { intent: 'pricing' }, final_stage: 'interested', created_at: '2026-12-17T08:00:00Z' }]
    const p = (await getCopilotPanel(CONV, { db })) as CopilotPanelDto
    expect(p).toMatchObject({ intent: 'specific_offer', intentSource: 'legacy', need: 'missing', analysis: null, confidence: null })
    expect(p.qualification.nextQuestion).toBe('Quelle formation vous intéresse exactement ?')
  })

  it('après analyse : informations fusionnées et sourcées, plan d’écran', async () => {
    const { db } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: okChat })
    const p = (await getCopilotPanel(CONV, { db })) as CopilotPanelDto
    expect(p).toMatchObject({ intent: 'explore_offer', intentSource: 'model', confidenceLabel: 'Élevée', need: null, evidenceRefs: ['r3'] })
    expect(p.facts.find((f) => f.key === 'job')).toMatchObject({ display: 'comptable', state: 'detected', sourceRef: 'r1' })
    expect(p.criteria.find((c) => c.key === 'format')).toMatchObject({ display: 'En ligne', state: 'detected' })
    expect(p.qualification.nextQuestion).toBe('Qu’aimeriez-vous savoir faire à la fin de la formation ?')
    expect(p.sections.map((s) => s.id)).toEqual(['qualification', 'offers', 'explore'])
  })

  it('une correction humaine l’emporte sur l’analyse, intention comprise', async () => {
    const { db, tables } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: okChat })
    tables.wa_copilot_fields = [
      { conversation_id: CONV, kind: 'intent', key: 'intent', state: 'corrected', value: 'company' },
      { conversation_id: CONV, kind: 'fact', key: 'job', state: 'cleared', value: null },
    ]
    const p = (await getCopilotPanel(CONV, { db })) as CopilotPanelDto
    expect(p.intentSource).toBe('forced')
    expect(p.intent).toBe('company')
    expect(p.facts.find((f) => f.key === 'job')?.state).toBe('cleared')
    expect(p.sections.map((s) => s.id)).toContain('company')
  })

  it('un message du client arrivé après l’analyse la rend à refaire', async () => {
    const { db, tables } = seed()
    await analyzeForCopilot(CONV, me, { db, chat: okChat })
    tables.wa_conversations[0].last_inbound_at = '2026-12-17T11:00:00.000Z'
    expect(((await getCopilotPanel(CONV, { db })) as CopilotPanelDto).need).toBe('new_message')
  })
})

describe('route du panneau', () => {
  const url = `http://localhost/api/inbox/conversations/${CONV}/copilot`
  const params = (id = CONV) => ({ params: Promise.resolve({ id }) })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sans accès : 403 ; identifiant invalide : 404', async () => {
    identity.getInboxIdentity.mockResolvedValue(null)
    expect((await GET(new NextRequest(url), params())).status).toBe(403)
    identity.getInboxIdentity.mockResolvedValue(me)
    expect((await GET(new NextRequest(url), params('x'))).status).toBe(404)
  })

  it('copilote coupé : le panneau le dit, rien d’autre', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    const { db, tables } = seed()
    tables.wa_settings = [{ key: 'copilot_settings', value: { enabled: false } }]
    admin.createAdminClient.mockReturnValue(db)
    expect(await (await GET(new NextRequest(url), params())).json()).toEqual({ panel: { enabled: false } })
  })

  it('POST : un refus renvoie le panneau et la raison en clair', async () => {
    identity.getInboxIdentity.mockResolvedValue(me)
    const { db } = seed()
    admin.createAdminClient.mockReturnValue(db)
    vi.stubEnv('OPENROUTER_API_KEY', '')
    vi.stubEnv('INBOX_ANALYSIS_PROVIDER', 'openrouter')
    const res = await POST(new NextRequest(url, { method: 'POST' }), params())
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.outcome).toMatchObject({ status: 'skipped', code: 'not_configured' })
    expect(body.outcome.message).toContain('pas configuré')
    expect(body.panel.enabled).toBe(true)
    vi.unstubAllEnvs()
  })
})
