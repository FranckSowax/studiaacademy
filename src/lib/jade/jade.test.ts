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
import { DATES_ALERT_REPEAT_TEXT, DATES_ALERT_TEXT, HANDOVER_TEXT, jadeSystemPrompt, jadeUserMessage, RYTHME_EN_LIGNE, STUDIA_LIVE_AVANTAGES } from './prompt'
import { handoverText, readJournal, isDatesAlertRequest, jadeForcedOff, parseJadeDecision, turnSkipReason, type ThreadLine } from './rules'
import { idEnvoi } from '@/lib/agent-messagerie/regles'
import { jadeOnClientMessage, jadeResumeWaiting } from './service'

const NOW = new Date('2026-12-20T15:00:00.000Z')
const line = (id: string, fromMe: boolean, minutesAgo: number, text: string | null = 'Bonjour', sentBy: string | null = null): ThreadLine => ({
  id,
  fromMe,
  sentBy,
  text,
  sentAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
})
const base = { messageId: 'c2', now: NOW, quietHours: 24, handover: null, stopped: false, repliesToday: 0, maxRepliesPerDay: 40 }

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
    expect(turnSkipReason({ ...base, lines, handover: { at: NOW.toISOString(), teamOnly: false } })).toBe('handed_over')
    expect(turnSkipReason({ ...base, lines, stopped: true })).toBe('stopped')
    expect(turnSkipReason({ ...base, lines: [line('c2', false, 1, null)] })).toBe('no_text')
    expect(turnSkipReason({ ...base, lines })).toBe('politeness')
    expect(turnSkipReason({ ...base, lines: [line('c2', false, 1)], repliesToday: 40 })).toBe('capped')
  })
})

describe('Jade — reprise après 30 minutes sans réponse de l’équipe', () => {
  const at = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString()
  const human = [line('h', true, 90, 'Souhaitez-vous commencer ?', 'user-uuid'), line('c2', false, 31, 'Oui')]
  it('lève le silence dû à un collègue, puis garde la main jusqu’à ce qu’il réécrive', () => {
    expect(turnSkipReason({ ...base, lines: human })).toBe('human_active')
    expect(turnSkipReason({ ...base, lines: human, resume: true })).toBeNull()
    const suite = [...human, line('j', true, 20, 'Voici', 'jade'), line('c3', false, 1, 'Et le prix ?')]
    expect(turnSkipReason({ ...base, messageId: 'c3', lines: suite, resumedAt: at(20) })).toBeNull()
    expect(turnSkipReason({ ...base, messageId: 'c3', lines: [...suite, line('h2', true, 10, 'Je prends', 'user-uuid')], resumedAt: at(20) })).toBe('human_active')
  })
  it('laisse à l’équipe ce qui lui est réservé, tant qu’une personne n’a pas répondu', () => {
    const lines = [line('j', true, 90, 'Je transmets', 'jade'), line('c2', false, 31, 'Alors ?')]
    expect(turnSkipReason({ ...base, lines, resume: true, handover: { at: at(90), teamOnly: true } })).toBe('handed_over')
    expect(turnSkipReason({ ...base, lines, resume: true, handover: { at: at(90), teamOnly: false } })).toBeNull()
    expect(turnSkipReason({ ...base, lines: [...lines, line('h', true, 60, 'C’est réglé', 'user-uuid')], resume: true, handover: { at: at(90), teamOnly: true } })).toBeNull()
  })
  it('lit le journal : motif de Jade, transmission de l’agent du Terminal, reprise', () => {
    const e = (action: string, min: number, details = {}) => ({ action, at: at(min), details })
    expect(readJournal([e('jade.handover', 50, { reason: 'incertain' })]).handover).toEqual({ at: at(50), teamOnly: false })
    expect(readJournal([e('jade.handover', 50, { reason: 'paiement' })]).handover?.teamOnly).toBe(true)
    expect(readJournal([e('jade.handover', 50, { reason: 'incertain' }), e('agent.handover', 40)]).handover).toEqual({ at: at(40), teamOnly: true })
    expect(readJournal([e('jade.resume', 20, { result: 'none' }), e('jade.resume', 30, { result: 'replied' })])).toMatchObject({ resumedAt: at(30), resumeTriedAt: at(20) })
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

describe('Jade — demandes d’alerte sur les dates', () => {
  it('reconnaît les deux boutons du site, pas une question libre', () => {
    expect(isDatesAlertRequest('Bonjour, prévenez-moi quand les dates seront publiées : ENA Gabon')).toBe(true)
    expect(isDatesAlertRequest('Bonjour, prévenez-moi de la prochaine session : BEAC')).toBe(true)
    expect(isDatesAlertRequest('Bonjour, prévenez-moi quand mon paiement est reçu')).toBe(false)
    expect(isDatesAlertRequest(null)).toBe(false)
  })
  it('les réponses fixes passent le filtre', () => {
    expect(forbiddenReason(DATES_ALERT_TEXT)).toBeNull()
    expect(forbiddenReason(DATES_ALERT_REPEAT_TEXT)).toBeNull()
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

  const alerte = (id: string, at: string, nom: string) => ({ id, public_ref: id, conversation_id: 'conv', from_me: false, sent_by: null, type: 'chat', text: `Bonjour, prévenez-moi quand les dates seront publiées : ${nom}`, sent_at: at })

  it('demande d’alerte sur les dates : réponse fixe, puis version courte, sans modèle ni passage de main', async () => {
    const { db, tables } = setup()
    tables.wa_messages.splice(0, 1, alerte('a1', '2026-12-20T14:50:00.000Z', 'Commission CEMAC'))
    const d = deps(db, { action: 'handover', text: '', reason: 'hors_catalogue' })
    expect(await jadeOnClientMessage('conv', 'a1', d)).toEqual({ status: 'replied', offers: 0 })
    tables.wa_messages.push(
      { id: 'j1', public_ref: 'j1', conversation_id: 'conv', from_me: true, sent_by: 'jade', type: 'chat', text: DATES_ALERT_TEXT, sent_at: '2026-12-20T14:51:00.000Z' },
      alerte('a2', '2026-12-20T14:52:00.000Z', 'ENA Gabon'),
    )
    expect(await jadeOnClientMessage('conv', 'a2', d)).toEqual({ status: 'replied', offers: 0 })
    expect(d.sendText.mock.calls).toEqual([['241@c.us', DATES_ALERT_TEXT], ['241@c.us', DATES_ALERT_REPEAT_TEXT]]) // fiches absentes : réponse générale
    expect(d.chat).not.toHaveBeenCalled()
    expect(tables.wa_copilot_audit.map((a) => a.action)).toEqual(['jade.reply', 'jade.reply'])
  })

  it('demande d’alerte après un passage de main : répond et laisse la conversation à l’équipe', async () => {
    const { db, tables } = setup()
    tables.wa_copilot_audit.push({ id: 'x', conversation_id: 'conv', action: 'jade.handover', created_at: '2026-12-20T14:55:00.000Z' })
    tables.wa_messages.push(alerte('a1', '2026-12-20T14:59:30.000Z', 'EAMAC'))
    tables.wa_conversations[0].status = 'replied'
    const d = deps(db, { action: 'none' })
    expect(await jadeOnClientMessage('conv', 'a1', d)).toEqual({ status: 'replied', offers: 0 })
    expect(tables.wa_conversations[0].status).toBe('open')
  })

  it('demande d’alerte : se tait si un humain a la main, laisse le modèle répondre si une autre question attend', async () => {
    const { db, tables } = setup()
    tables.wa_messages.push(alerte('a1', '2026-12-20T14:59:30.000Z', 'EAMAC'))
    const d = deps(db, { action: 'reply', text: 'Vous visez quel métier ?', offers: [] })
    await jadeOnClientMessage('conv', 'a1', d)
    expect(d.chat).toHaveBeenCalledOnce()
    tables.wa_messages.push({ id: 'h', public_ref: 'h', conversation_id: 'conv', from_me: true, sent_by: 'user-uuid', type: 'chat', text: 'Bonsoir', sent_at: '2026-12-20T14:59:40.000Z' }, alerte('a2', '2026-12-20T14:59:50.000Z', 'BEAC'))
    expect(await jadeOnClientMessage('conv', 'a2', d)).toEqual({ status: 'skipped', reason: 'human_active' })
  })

  const beac = {
    slug: 'concours-beac-aes', publie: true, famille: 'concours_emploi', intitule: "Concours BEAC – Agents d'Encadrement Supérieur (AES)",
    organisme: "Banque des États de l'Afrique Centrale", statut: 'prevu', date_ouverture: null, date_limite: null, date_epreuve: null, fiabilite: 'officiel',
    conditions: '21 à 32 ans (35 ans avec 5 ans de responsabilités supérieures); Bac+4/5 selon le métier', epreuves: '1 h culture générale', frais: 'Aucun frais',
    pieces: ['casier judiciaire < 3 mois', 'copies certifiées des diplômes'], pieges: [], prepa_prix_fcfa: 50000, priorite: 'P0',
  }

  it('bouton BEAC : répond avec l’état de la page, puis avec les dates dès qu’elles y sont', async () => {
    const { db, tables } = setup()
    tables.concours = [{ ...beac }]
    tables.wa_messages.splice(0, 1, alerte('a1', '2026-12-20T14:59:30.000Z', beac.intitule))
    const d = deps(db, { action: 'none' })
    await jadeOnClientMessage('conv', 'a1', d)
    expect(d.sendText.mock.calls[0]).toEqual(['241@c.us', expect.stringMatching(/pas encore publiées.*tous les jours[^]*\/concours\/concours-beac-aes#alerte[^]*réseaux sociaux/)])
    tables.concours[0].date_limite = '2027-02-15'
    await jadeOnClientMessage('conv', 'a1', d)
    expect(d.sendText.mock.calls[1]).toEqual(['241@c.us', expect.stringContaining('clôture des inscriptions le 15 février 2027')])
    expect(d.chat).not.toHaveBeenCalled()
  })

  it('question libre sur la BEAC : la page part au modèle, ses chiffres passent, les autres non', async () => {
    const { db, tables } = setup()
    tables.concours = [{ ...beac }]
    tables.wa_messages[0].text = 'Qui peut candidater au concours BEAC ?'
    const bon = 'Il faut un Bac+4 ou Bac+5, avoir de 21 à 32 ans et un casier judiciaire de moins de 3 mois. La préparation Standard coûte 50 000 FCFA.'
    const d = deps(db, { action: 'reply', text: bon, offers: [] })
    expect(await jadeOnClientMessage('conv', 'c2', d)).toEqual({ status: 'replied', offers: 0 })
    expect(JSON.stringify(d.chat.mock.calls)).toContain('21 à 32 ans')
    const faux = deps(db, { action: 'reply', text: 'Clôture le 12 mars 2027.', offers: [] })
    expect(await jadeOnClientMessage('conv', 'c2', faux)).toEqual({ status: 'handover', reason: 'filtre' })
  })

  it('STOP : confirme puis se tait pour de bon', async () => {
    const { db, tables } = setup()
    const d = deps(db, { action: 'stop', text: 'C’est noté, vous ne recevrez plus de message.' })
    expect(await jadeOnClientMessage('conv', 'c2', d)).toEqual({ status: 'stop' })
    tables.wa_messages.push({ id: 'c3', public_ref: 'r3', conversation_id: 'conv', from_me: false, sent_by: null, type: 'chat', text: 'Encore là ?', sent_at: '2026-12-20T14:59:30.000Z' })
    expect(await jadeOnClientMessage('conv', 'c3', d)).toEqual({ status: 'skipped', reason: 'stopped' })
  })
  describe('passage de reprise', () => {
    const waiting = (inboundMin = 31) => {
      const at = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString()
      const { db, tables } = fakeDb(
        {
          wa_settings: [],
          wa_copilot_audit: [],
          wa_send_requests: [],
          wa_conversations: [{ id: 'conv', chat_id: '241@c.us', status: 'open', unread_count: 1, last_inbound_at: at(inboundMin) }],
          wa_messages: [
            { id: 'h', public_ref: 'rh', conversation_id: 'conv', from_me: true, sent_by: 'user-uuid', type: 'chat', text: 'Souhaitez-vous commencer ?', sent_at: at(inboundMin + 7) },
            { id: 'c2', public_ref: 'r2', conversation_id: 'conv', from_me: false, sent_by: null, type: 'chat', text: 'Oui je souhaite me préparer', sent_at: at(inboundMin) },
          ],
        },
        { wa_send_requests: 'request_id' },
      )
      return { db, tables }
    }
    const oui = { action: 'reply', text: 'Voici la fiche.', offers: [] }

    it('répond une fois au client laissé sans réponse par un collègue', async () => {
      const { db, tables } = waiting()
      const d = deps(db, oui)
      expect(await jadeResumeWaiting(d)).toBe(1)
      expect(JSON.stringify(d.chat.mock.calls)).toContain('Reprise :')
      expect(tables.wa_copilot_audit.map((a) => a.action)).toEqual(['jade.reply', 'jade.resume'])
      await jadeResumeWaiting(d)
      expect(d.sendText).toHaveBeenCalledTimes(1)
    })
    it('pas avant 30 minutes, ni après 6 heures', async () => {
      for (const min of [29, 361]) {
        const d = deps(waiting(min).db, oui)
        expect(await jadeResumeWaiting(d)).toBe(0)
        expect(d.chat).not.toHaveBeenCalled()
      }
    })
    it('n’envoie rien si l’agent du Terminal répond à ce message, ou l’a transmis', async () => {
      const a = waiting()
      a.tables.wa_send_requests.push({ request_id: idEnvoi('conv', 'r2'), conversation_id: 'conv', kind: 'text', status: 'sent', updated_at: NOW.toISOString() })
      const d = deps(a.db, oui)
      expect(await jadeResumeWaiting(d)).toBe(0)
      const b = waiting()
      b.tables.wa_copilot_audit.push({ conversation_id: 'conv', action: 'agent.handover', details: {}, created_at: new Date(NOW.getTime() - 10 * 60_000).toISOString() })
      const e = deps(b.db, oui)
      expect(await jadeResumeWaiting(e)).toBe(0)
      expect(e.chat).not.toHaveBeenCalled()
      expect(d.sendText).not.toHaveBeenCalled()
      expect(e.sendText).not.toHaveBeenCalled()
    })
    it('sujet à transmettre : aucun message, conversation toujours à traiter, pas de nouvel essai', async () => {
      const { db, tables } = waiting()
      const d = deps(db, { action: 'handover', text: 'Je transmets.', reason: 'paiement' })
      expect(await jadeResumeWaiting(d)).toBe(0)
      for (const a of tables.wa_copilot_audit) a.created_at = NOW.toISOString() // la fausse base horodate au 17 décembre
      await jadeResumeWaiting(d)
      expect(d.chat).toHaveBeenCalledTimes(1)
      expect(d.sendText).not.toHaveBeenCalled()
      expect(tables.wa_conversations[0].status).toBe('open')
    })
  })
})
