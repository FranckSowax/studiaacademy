import { beforeEach, describe, expect, it, vi } from 'vitest'

const wa = vi.hoisted(() => ({ markChatSeen: vi.fn(async () => undefined), sendTextToChat: vi.fn(async () => ({})), WahaSendError: class extends Error {} }))
const envoi = vi.hoisted(() => ({
  recordSentMessage: vi.fn(async () => 'out'),
  envoyerAvecRepli: vi.fn(async (c: { id: string; chat_id: string }, f: (id: string) => Promise<unknown>) => ({ raw: await f(c.chat_id), conversationId: c.id })),
  InboxSendError: class extends Error {},
}))
const offres = vi.hoisted(() => ({
  loadOffers: vi.fn(async () => [
    { key: 'formation:1', source: 'formation', id: '1', group: 'formation', title: 'IA au bureau', subtitle: null, price: 50000, cover: null, url: 'https://www.studia.academy/formations/ia-bureau', ref: 'ia-bureau', date: null, place: null, duration: null },
  ]),
  sendOffersFromInbox: vi.fn(async () => ({ sent: 2, total: 2, message: null })),
}))
vi.mock('@/lib/whatsapp', () => wa)
vi.mock('@/lib/inbox/send', () => envoi)
vi.mock('@/lib/inbox/offers', () => offres)
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

import { GET as LISTE, POST as CHERCHER } from '@/app/api/agent/messagerie/route'
import { POST as AGIR } from '@/app/api/agent/messagerie/[id]/route'
import { fakeDb } from '@/lib/copilot/test-fake-db'
import { turnSkipReason, type ThreadLine } from '@/lib/jade/rules'
import { idEnvoi, noteAvec, raisonAttente } from './regles'
import { ActionAgentSchema, agir, chercher, dossier, rejouer, relever } from './service'

const NOW = new Date('2027-01-01T12:00:00.000Z')
const il_y_a = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString()
const ligne = (id: string, fromMe: boolean, min: number, sentBy: string | null = null): ThreadLine => ({ id, fromMe, sentBy, text: 'x', sentAt: il_y_a(min) })
const base = { statut: 'open', attribueeA: null, transmisLe: null, stop: false, maintenant: NOW }

describe('agent du Terminal — quelles conversations prendre', () => {
  it('prend une conversation ouverte sans réponse, même après un passage de main de Jade', () => {
    expect(raisonAttente({ ...base, lignes: [ligne('c', false, 10)] })).toBeNull()
    expect(raisonAttente({ ...base, lignes: [ligne('c', false, 10), ligne('j', true, 9, 'jade')] })).toBeNull()
  })
  it('laisse Jade répondre d’abord, et ne passe jamais par-dessus un humain', () => {
    expect(raisonAttente({ ...base, lignes: [ligne('c', false, 1)] })).toBe('jade_d_abord')
    expect(raisonAttente({ ...base, lignes: [ligne('h', true, 20, null), ligne('c', false, 10)] })).toBe('humain_actif')
    expect(raisonAttente({ ...base, lignes: [ligne('h', true, 120, 'u1'), ligne('c', false, 10)] })).toBeNull()
    expect(raisonAttente({ ...base, attribueeA: 'u1', lignes: [ligne('h', true, 120, 'u1'), ligne('c', false, 10)] })).toBe('humain_actif')
    // Ni la personne, ni Jade à 30 minutes n'ont répondu : l'agent prend.
    expect(raisonAttente({ ...base, attribueeA: 'u1', lignes: [ligne('h', true, 120, 'u1'), ligne('c', false, 44)] })).toBe('humain_actif')
    expect(raisonAttente({ ...base, attribueeA: 'u1', lignes: [ligne('h', true, 120, 'u1'), ligne('c', false, 46)] })).toBeNull()
  })
  it('s’abstient : répondue, STOP, trop ancien, déjà transmise (jusqu’au message suivant)', () => {
    const lignes = [ligne('c', false, 10)]
    expect(raisonAttente({ ...base, statut: 'replied', lignes })).toBe('rien_a_repondre')
    expect(raisonAttente({ ...base, stop: true, lignes })).toBe('stop')
    expect(raisonAttente({ ...base, lignes: [ligne('c', false, 8 * 24 * 60)] })).toBe('trop_ancien')
    expect(raisonAttente({ ...base, transmisLe: il_y_a(5), lignes })).toBe('deja_transmis')
    expect(raisonAttente({ ...base, transmisLe: il_y_a(15), lignes })).toBeNull()
  })
  it('Jade ne se tait pas à cause de l’agent', () => {
    const lines = [ligne('a', true, 30, 'agent-terminal'), ligne('c', false, 1)]
    expect(turnSkipReason({ messageId: 'c', lines, now: NOW, quietHours: 24, handover: null, stopped: false, repliesToday: 0, maxRepliesPerDay: 40 })).toBeNull()
  })
  it('un envoi par message du client ; la note de l’équipe est gardée', () => {
    expect(idEnvoi('a', 'r1')).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    expect(idEnvoi('a', 'r1')).toBe(idEnvoi('a', 'r1'))
    expect(idEnvoi('a', 'r1')).not.toBe(idEnvoi('a', 'r2'))
    expect(noteAvec('Rappeler lundi', 'Vocal')).toBe('Vocal\nRappeler lundi')
    expect(noteAvec('x'.repeat(2000), 'Vocal')).toHaveLength(2000)
  })
})

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const preparer = (conv: Record<string, unknown> = {}) =>
  fakeDb(
    {
      wa_conversations: [{ id: ID, chat_id: '241@c.us', phone: '24107994930', name: 'Awa', status: 'open', unread_count: 1, last_inbound_at: il_y_a(10), last_message_at: il_y_a(10), ...conv }],
      wa_messages: [{ id: 'm1', public_ref: 'r1', conversation_id: ID, from_me: false, type: 'text', text: 'C’est combien l’IA au bureau ?', sent_at: il_y_a(10) }],
      wa_copilot_audit: [],
      wa_send_requests: [],
      concours: [],
    },
    { wa_send_requests: 'request_id' },
  )
type Db = Parameters<typeof agir>[2]
const action = (a: unknown) => ActionAgentSchema.parse(a)

describe('agent du Terminal — de bout en bout (fausse base)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('relève, cherche par numéro avec le 0, ouvre le dossier avec prix et page', async () => {
    const db = preparer().db as unknown as Db
    expect((await relever(db, NOW)).a_traiter).toMatchObject([{ id: ID, dernier_message: 'r1', attente_minutes: 10 }])
    expect(await chercher('07 99 49 30', db, NOW)).toHaveLength(1)
    expect(await chercher('+241 07 99 49 30', db, NOW)).toHaveLength(1)
    const d = await dossier(ID, [], db, NOW)
    expect(d?.fil).toMatchObject([{ de: 'Client', ref: 'r1' }])
    expect(d?.offres[0].texte).toMatch(/50\s000 FCFA/)
  })

  it('répond une seule fois, avec un prix lu dans le catalogue', async () => {
    const { db, tables } = preparer()
    const a = action({ action: 'repondre', dernier_message: 'r1', texte: 'Bonjour, la formation est à 50 000 FCFA.', offres: ['formation:1'] })
    expect(await agir(ID, a, db as unknown as Db, NOW)).toMatchObject({ ok: true })
    expect(await agir(ID, a, db as unknown as Db, NOW)).toMatchObject({ ok: true, deja_envoye: true })
    expect(wa.sendTextToChat).toHaveBeenCalledTimes(1)
    expect(envoi.recordSentMessage).toHaveBeenCalledWith({}, expect.objectContaining({ id: 'agent-terminal' }))
    expect(tables.wa_copilot_audit).toMatchObject([{ action: 'agent.reply' }])
  })

  it('refuse un prix inventé, une promesse, une offre inconnue, et n’envoie rien', async () => {
    const db = preparer().db as unknown as Db
    for (const extra of [
      { texte: 'C’est à 40 000 FCFA.', offres: ['formation:1'] },
      { texte: 'C’est à 50 000 FCFA.' },
      { texte: 'Votre emploi est garanti.' },
      { texte: 'Voici.', fiches: ['formation:9'] },
    ]) expect(await agir(ID, action({ action: 'repondre', dernier_message: 'r1', ...extra }), db, NOW)).toMatchObject({ ok: false, status: 422 })
    expect(wa.sendTextToChat).not.toHaveBeenCalled()
  })

  it('refuse si le client a réécrit ou si la conversation est déjà répondue', async () => {
    expect(await agir(ID, action({ action: 'repondre', dernier_message: 'r0', texte: 'Bonjour' }), preparer().db as unknown as Db, NOW)).toMatchObject({ status: 409 })
    expect(await agir(ID, action({ action: 'classer', dernier_message: 'r1' }), preparer({ status: 'replied' }).db as unknown as Db, NOW)).toMatchObject({ status: 409 })
    expect(wa.sendTextToChat).not.toHaveBeenCalled()
  })

  it('essai sur un ancien message : fil coupé avant la réponse, filtre appliqué, rien d’envoyé ni modifié', async () => {
    const { db, tables } = preparer({ status: 'replied' })
    tables.wa_messages.push(
      { id: 'm2', public_ref: 'r2', conversation_id: ID, from_me: true, type: 'text', text: 'Réponse donnée', sent_at: il_y_a(8) },
      { id: 'm3', public_ref: 'r3', conversation_id: ID, from_me: false, type: 'text', text: 'Merci', sent_at: il_y_a(6) },
    )
    const d = db as unknown as Db
    expect((await rejouer(d, NOW)).a_traiter).toMatchObject([{ id: ID, dernier_message: 'r1', a_traiter: true }])
    expect((await dossier(ID, [], d, NOW, 'r1'))?.fil).toMatchObject([{ ref: 'r1' }])
    expect(await dossier(ID, [], d, NOW, 'inconnu')).toBeNull()
    const avant = JSON.stringify(tables)
    const a = (x: unknown) => agir(ID, action(x), d, NOW, true)
    expect(await a({ action: 'repondre', dernier_message: 'r1', texte: 'C’est à 50 000 FCFA.', offres: ['formation:1'] })).toEqual({ ok: true, essai: true })
    expect(await a({ action: 'repondre', dernier_message: 'r1', texte: 'C’est à 40 000 FCFA.' })).toMatchObject({ status: 422 })
    for (const autre of ['classer', 'stop']) expect(await a({ action: autre, dernier_message: 'r1' })).toEqual({ ok: true, essai: true })
    expect(await a({ action: 'transmettre', dernier_message: 'r1', motif: 'Remise' })).toEqual({ ok: true, essai: true })
    expect(JSON.stringify(tables)).toBe(avant)
    expect(wa.sendTextToChat).not.toHaveBeenCalled()
  })

  it('un échec des fiches ne fait pas renvoyer le texte', async () => {
    offres.sendOffersFromInbox.mockRejectedValueOnce(new Error('panne'))
    const db = preparer().db as unknown as Db
    const a = action({ action: 'repondre', dernier_message: 'r1', texte: 'Voici la fiche.', fiches: ['formation:1'] })
    expect(await agir(ID, a, db, NOW)).toMatchObject({ ok: true, fiches_en_echec: true })
    await agir(ID, a, db, NOW)
    expect(wa.sendTextToChat).toHaveBeenCalledTimes(1)
  })

  it('transmettre laisse la conversation ouverte avec une note ; classer la ferme ; stop vaut pour Jade', async () => {
    const t = preparer({ note: 'Rappeler' })
    expect(await agir(ID, action({ action: 'transmettre', dernier_message: 'r1', motif: 'Demande de remise' }), t.db as unknown as Db, NOW)).toEqual({ ok: true })
    expect(t.tables.wa_conversations[0]).toMatchObject({ status: 'open', note: expect.stringMatching(/^\[Agent IA, .*\] Demande de remise\nRappeler$/) })
    const c = preparer()
    await agir(ID, action({ action: 'classer', dernier_message: 'r1' }), c.db as unknown as Db, NOW)
    expect(c.tables.wa_conversations[0]).toMatchObject({ status: 'replied', unread_count: 0 })
    const s = preparer()
    await agir(ID, action({ action: 'stop', dernier_message: 'r1' }), s.db as unknown as Db, NOW)
    expect(s.tables.wa_copilot_audit).toMatchObject([{ action: 'jade.stop' }])
    expect(wa.sendTextToChat).toHaveBeenCalledTimes(1)
  })
})

describe('agent du Terminal — accès', () => {
  const url = 'http://localhost/api/agent/messagerie'
  const ctx = { params: Promise.resolve({ id: ID }) }
  it('fermé sans clé (503) ; la clé des autres agents est refusée (401)', async () => {
    delete process.env.AGENT_MESSAGERIE_KEY
    process.env.AGENT_PROSPECTION_KEY = 'p'.repeat(40)
    expect((await LISTE(new Request(url))).status).toBe(503)
    process.env.AGENT_MESSAGERIE_KEY = 'm'.repeat(40)
    const autre = { headers: { authorization: `Bearer ${'p'.repeat(40)}` } }
    expect((await LISTE(new Request(url, autre))).status).toBe(401)
    expect((await CHERCHER(new Request(url, { ...autre, method: 'POST', body: '{}' }))).status).toBe(401)
    expect((await AGIR(new Request(url, { ...autre, method: 'POST', body: '{}' }), ctx)).status).toBe(401)
    const bonne = { method: 'POST', body: '{}', headers: { authorization: `Bearer ${'m'.repeat(40)}` } }
    expect((await AGIR(new Request(url, bonne), ctx)).status).toBe(400)
    expect((await AGIR(new Request(url, { ...bonne, body: '{"action":"essai"}' }), ctx)).status).toBe(400)
  })
})
