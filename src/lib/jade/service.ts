// ============================================
// Jade — réponse automatique aux clients (serveur uniquement)
// ============================================
// Appelée par le webhook WAHA après l'enregistrement d'un message du client.
// Ne lève jamais : un échec de Jade laisse la conversation à l'équipe,
// exactement comme avant.
//
// Arrêts : JADE_DISABLED=true (variable d'environnement), ou réglages du
// copilote (wa_settings « copilot_settings ») : enabled=false ou
// jadeEnabled=false.

import { extractModelJson } from '@/lib/inbox/analysis'
import { getAppConfig } from '@/lib/config/app-config'
import { loadOffers } from '@/lib/inbox/offers'
import { recordSentMessage } from '@/lib/inbox/send'
import { createAdminClient } from '@/lib/supabase/admin'
import { markChatSeen, sendTextToChat } from '@/lib/whatsapp'
import { sendOffersFromInbox } from '@/lib/inbox/offers'
import { buildNumberedDialogue, dialogueUserMessage } from '@/lib/copilot/analysis-rules'
import type { ChatFn } from '@/lib/copilot/analyze'
import { getCopilotPanel } from '@/lib/copilot/panel-state'
import { getCopilotSettings, logCopilotEvent } from '@/lib/copilot/service'
import { INTENTS } from '@/lib/copilot/taxonomy'
import { lireConcoursPublies } from '@/lib/concours/service'
import type { Concours } from '@/lib/concours/regles'
import { alerteDejaExpliquee, ficheDuBouton, ficheEnTexte, fichesCitees, pageConcours, problemeAvecFiches, reponseAlerte } from './concours'
import { idEnvoi } from '@/lib/agent-messagerie/regles'
import { runOnce, SendInProgressError } from '@/lib/inbox/send-requests'
import { jadeChat } from './model'
import { jadeSystemPrompt, jadeUserMessage, RESUME_NOTE, type JadeCatalogueItem, type JadeContext } from './prompt'
import {
  answersAlertDirectly,
  handoverText,
  jadeForcedOff,
  jadeTextProblem,
  JADE_DEBOUNCE_MS,
  JADE_IDENTITY,
  JADE_RESUME_MAX_MS,
  JADE_RESUME_MS,
  parseJadeDecision,
  readJournal,
  turnSkipReason,
  type HandoverReason,
  type JournalEntry,
  type SkipReason,
  type ThreadLine,
} from './rules'

type Db = ReturnType<typeof createAdminClient>

export type JadeOutcome =
  | { status: 'skipped'; reason: SkipReason | 'not_found' | 'model' | 'newer_message' | 'none' | 'already_tried' }
  | { status: 'replied'; offers: number }
  | { status: 'handover'; reason: HandoverReason }
  | { status: 'stop' }

export interface JadeDeps {
  db?: Db
  chat?: ChatFn
  now?: () => Date
  wait?: (ms: number) => Promise<void>
  /** Envoi d'un texte : renvoie la réponse brute de WAHA. */
  sendText?: (chatId: string, text: string) => Promise<unknown>
  sendOffers?: (conversationId: string, keys: string[]) => Promise<void>
}

const DAY_MS = 86_400_000
const STOP_TEXT = 'C’est noté, vous ne recevrez plus de message de notre part.'
const ms = (iso: string) => new Date(iso).getTime()

async function readThread(db: Db, conversationId: string, limit: number): Promise<(ThreadLine & { type: string; ref: string })[]> {
  const { data } = await db
    .from('wa_messages')
    .select('id, public_ref, from_me, sent_by, type, text, sent_at')
    .eq('conversation_id', conversationId)
    .order('sent_at', { ascending: false })
    .limit(limit)
  return ((data ?? []) as Record<string, unknown>[]).map((m) => ({
    id: String(m.id),
    ref: String(m.public_ref ?? m.id),
    fromMe: m.from_me === true,
    sentBy: typeof m.sent_by === 'string' ? m.sent_by : null,
    type: String(m.type ?? 'chat'),
    text: typeof m.text === 'string' ? m.text : null,
    sentAt: String(m.sent_at),
  }))
}

async function lastAudit(db: Db, conversationId: string, action: string): Promise<string | null> {
  const q = db.from('wa_copilot_audit').select('created_at').eq('conversation_id', conversationId).eq('action', action)
  const { data } = await q.order('created_at', { ascending: false }).limit(1)
  const row = (data ?? [])[0] as { created_at?: string } | undefined
  return row?.created_at ?? null
}

/** Transmissions et reprises récentes de la conversation. */
async function journal(db: Db, conversationId: string, since: Date): Promise<JournalEntry[]> {
  const { data, error } = await db
    .from('wa_copilot_audit')
    .select('action, details, created_at')
    .eq('conversation_id', conversationId)
    .in('action', ['jade.handover', 'agent.handover', 'jade.resume'])
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(50)
  // WHY: sans journal, on ne sait pas si l'équipe a la main ; mieux vaut se taire.
  if (error) throw new Error('lecture du journal')
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    action: String(r.action),
    at: String(r.created_at),
    details: (r.details ?? {}) as Record<string, unknown>,
  }))
}

async function countAudit(db: Db, conversationId: string, action: string, since: Date): Promise<number> {
  const { count } = await db
    .from('wa_copilot_audit')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .eq('action', action)
    .gte('created_at', since.toISOString())
  return count ?? 0
}

async function context(conversationId: string, db: Db): Promise<{ ctx: JadeContext | null; handover: boolean }> {
  try {
    const panel = await getCopilotPanel(conversationId, { db })
    if (!panel.enabled) return { ctx: null, handover: false }
    const known = [...panel.criteria, ...panel.facts]
      .filter((f) => f.display !== null && (f.state === 'detected' || f.state === 'corrected' || f.state === 'confirmed'))
      .map((f) => `${f.label} : ${f.display}`)
    return {
      ctx: {
        intentLabel: panel.intentLabel,
        language: panel.language,
        known,
        nextQuestion: panel.qualification.nextQuestion,
        objections: panel.objections,
      },
      handover: INTENTS[panel.intent].handover,
    }
  } catch {
    return { ctx: null, handover: false }
  }
}

async function catalogue(): Promise<JadeCatalogueItem[]> {
  try {
    return (await loadOffers()).map((o) => ({ key: o.key, group: o.group, title: o.title, subtitle: o.subtitle, category: o.category ?? null }))
  } catch {
    return []
  }
}

/** Pages concours publiées ; vide si la lecture échoue (Jade répond alors comme sans page). */
async function pagesConcours(db: Db): Promise<Concours[]> {
  try {
    return (await lireConcoursPublies(db)) ?? []
  } catch {
    return []
  }
}

/**
 * Remet la conversation dans « à traiter » pour l'équipe : l'envoi de Jade
 * l'a marquée répondue.
 */
async function giveBackToTeam(db: Db, conversationId: string): Promise<void> {
  const { error } = await db.from('wa_conversations').update({ status: 'open', unread_count: 1 }).eq('id', conversationId).neq('status', 'closed')
  if (error) console.error('[jade] conversation non rendue à l’équipe:', error.code ?? 'erreur')
}

/**
 * Répond (ou non) au message `messageId` du client dans `conversationId`.
 * `resume` : passage de reprise (voir jadeResumeWaiting), sans phrase de passage
 * de main, et avec un envoi unique partagé avec l'agent du Terminal.
 */
export async function jadeOnClientMessage(conversationId: string, messageId: string, deps: JadeDeps = {}, resume = false): Promise<JadeOutcome> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? (() => new Date())
  const settings = await getCopilotSettings(db)
  if (jadeForcedOff() || !settings.enabled || !settings.jadeEnabled) return { status: 'skipped', reason: 'disabled' }

  if (!resume) await (deps.wait ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms))))(JADE_DEBOUNCE_MS)

  const { data: conv } = await db.from('wa_conversations').select('id, chat_id, status').eq('id', conversationId).maybeSingle()
  if (!conv) return { status: 'skipped', reason: 'not_found' }
  const chatId = String(conv.chat_id)

  const t = now()
  const quietSince = new Date(t.getTime() - settings.jadeQuietHours * 3_600_000)
  const [lines, entries, stoppedAt, repliesToday] = await Promise.all([
    readThread(db, conversationId, settings.analysisMessages),
    journal(db, conversationId, quietSince),
    lastAudit(db, conversationId, 'jade.stop'),
    countAudit(db, conversationId, 'jade.reply', new Date(t.getTime() - DAY_MS)),
  ])
  const { handover: lastHandover, resumedAt, resumeTriedAt } = readJournal(entries)
  const asked = lines.find((l) => l.id === messageId)
  // Une seule tentative de reprise par message du client.
  if (resume && asked && resumeTriedAt && ms(resumeTriedAt) >= ms(asked.sentAt)) return { status: 'skipped', reason: 'already_tried' }
  const alert = answersAlertDirectly(messageId, lines, lastHandover !== null)
  const skip = turnSkipReason({
    messageId,
    lines,
    now: t,
    quietHours: settings.jadeQuietHours,
    // Une demande d'alerte reçoit une réponse du serveur : le silence après un passage de main ne s'y applique pas.
    handover: alert ? null : lastHandover,
    resumedAt,
    resume,
    stopped: stoppedAt !== null,
    repliesToday,
    maxRepliesPerDay: settings.jadeRepliesPerConversationPerDay,
  })
  if (skip) return { status: 'skipped', reason: skip }

  const sendText = deps.sendText ?? sendTextToChat
  const send = async (text: string) => {
    await markChatSeen(chatId).catch(() => undefined)
    await recordSentMessage(await sendText(chatId, text), JADE_IDENTITY)
  }

  const noteResume = async (result: 'replied' | 'handover' | 'none') => {
    if (resume) await logCopilotEvent({ actor: JADE_IDENTITY, action: 'jade.resume', conversationId, details: { result } }, db)
  }
  // À la reprise, l'agent du Terminal peut répondre au même moment : même identifiant d'envoi, un seul part.
  const once = async (deliver: () => Promise<void>): Promise<boolean> => {
    if (!resume || !asked) return deliver().then(() => true)
    try {
      const done = await runOnce({ requestId: idEnvoi(conversationId, asked.ref), conversationId, kind: 'text', actorId: JADE_IDENTITY.id }, deliver, { db })
      return !done.replayed
    } catch (error) {
      if (error instanceof SendInProgressError) return false
      throw error
    }
  }

  const { siteUrl } = getAppConfig().brand
  const concours = await pagesConcours(db)
  if (alert) {
    const fiche = ficheDuBouton(lines.find((l) => l.id === messageId)?.text ?? null, concours)
    try {
      if (!(await once(() => send(reponseAlerte(fiche, alerteDejaExpliquee(lines, quietSince), siteUrl, t))))) return { status: 'skipped', reason: 'already_answered' }
      // L'envoi marque la conversation répondue ; ce qui a été transmis avant attend toujours l'équipe.
      if (lastHandover) await giveBackToTeam(db, conversationId)
      await logCopilotEvent({ actor: JADE_IDENTITY, action: 'jade.reply', conversationId, details: { offers: 0 } }, db)
      await noteResume('replied')
      return { status: 'replied', offers: 0 }
    } catch (error) {
      console.error('[jade] envoi échoué:', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
      await giveBackToTeam(db, conversationId)
      return { status: 'skipped', reason: 'model' }
    }
  }

  const [{ ctx, handover: intentHandover }, offers] = await Promise.all([context(conversationId, db), catalogue()])
  const handover = async (text: string, reason: HandoverReason): Promise<JadeOutcome> => {
    // À la reprise, le client a déjà eu une réponse de l'équipe ou cette phrase : la conversation reste simplement à traiter.
    if (!resume) {
      await send(handoverText(text))
      await giveBackToTeam(db, conversationId)
    }
    await logCopilotEvent({ actor: JADE_IDENTITY, action: 'jade.handover', conversationId, details: { reason } }, db)
    await noteResume('handover')
    return { status: 'handover', reason }
  }

  // Réclamation reconnue par le copilote : passage de main sans appeler le modèle.
  if (intentHandover) return handover('', 'plainte')

  const dialogue = buildNumberedDialogue(lines, settings.analysisMessages)
  const dits = lines.filter((l) => !l.fromMe && l.text).slice(0, 6).map((l) => l.text ?? '')
  const citees = fichesCitees(dits, concours)
  const pages = citees.map((c) => ficheEnTexte(c, siteUrl, t))
  let raw: unknown
  try {
    const call = await (deps.chat ?? jadeChat)([
      { role: 'system', content: jadeSystemPrompt(getAppConfig().brand.name) },
      { role: 'user', content: dialogueUserMessage(`${resume ? `${RESUME_NOTE}\n\n` : ''}${jadeUserMessage(ctx, offers, dialogue.text, pages)}`, t) },
    ])
    raw = extractModelJson(call.content)
  } catch (error) {
    console.error('[jade] modèle indisponible:', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return { status: 'skipped', reason: 'model' }
  }

  // Le client a écrit pendant que Jade réfléchissait : la réponse partira pour le message suivant.
  const fresh = await readThread(db, conversationId, 5)
  const latestClient = fresh.filter((l) => !l.fromMe).sort((a, b) => ms(b.sentAt) - ms(a.sentAt))[0]
  if (latestClient && latestClient.id !== messageId) return { status: 'skipped', reason: 'newer_message' }
  const askedAt = ms(lines.find((x) => x.id === messageId)?.sentAt ?? t.toISOString())
  if (fresh.some((l) => l.fromMe && ms(l.sentAt) > askedAt)) {
    return { status: 'skipped', reason: 'already_answered' }
  }
  // L'agent du Terminal a transmis ce message pendant la réflexion : il attend l'équipe.
  if (resume && (await journal(db, conversationId, new Date(askedAt))).some((e) => e.action === 'agent.handover')) {
    return { status: 'skipped', reason: 'handed_over' }
  }

  const decision = parseJadeDecision(raw)
  try {
    switch (decision.action) {
      case 'none':
        await noteResume('none')
        return { status: 'skipped', reason: 'none' }
      case 'stop':
        if (!(await once(() => send(decision.text && !jadeTextProblem(decision.text) ? decision.text : STOP_TEXT)))) return { status: 'skipped', reason: 'already_answered' }
        await giveBackToTeam(db, conversationId)
        await logCopilotEvent({ actor: JADE_IDENTITY, action: 'jade.stop', conversationId }, db)
        return { status: 'stop' }
      case 'handover':
        return await handover(decision.text, decision.reason)
      case 'reply': {
        const known = new Set(offers.map((o) => o.key))
        const keys = decision.offers.filter((k) => known.has(k))
        const problem = decision.text ? problemeAvecFiches(decision.text, pages, citees.map((c) => pageConcours(c, siteUrl))) : null
        if (problem) {
          await logCopilotEvent({ actor: JADE_IDENTITY, action: 'jade.blocked', conversationId, details: { reason: problem } }, db)
          return await handover('', 'filtre')
        }
        const sent = await once(async () => {
          if (decision.text) await send(decision.text)
          if (keys.length > 0) {
            await (deps.sendOffers ??
              ((id, k) => sendOffersFromInbox(JADE_IDENTITY, id, { keys: k, covers: true, assign: false }).then(() => undefined)))(conversationId, keys)
          }
        })
        if (!sent) return { status: 'skipped', reason: 'already_answered' }
        await logCopilotEvent({ actor: JADE_IDENTITY, action: 'jade.reply', conversationId, details: { offers: keys.length } }, db)
        await noteResume('replied')
        return { status: 'replied', offers: keys.length }
      }
    }
  } catch (error) {
    // Envoi WhatsApp en échec : la conversation reste à l'équipe.
    console.error('[jade] envoi échoué:', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    await giveBackToTeam(db, conversationId)
    return { status: 'skipped', reason: 'model' }
  }
}

/** Conversations reprises au plus par passage. */
const RESUME_BATCH = 20

/**
 * Passage de reprise (toutes les 5 minutes, reprise-planifiee.ts) : Jade
 * répond aux clients qui attendent depuis 30 minutes sans réponse de l'équipe,
 * même si un collègue avait la main. Renvoie le nombre de réponses envoyées.
 */
export async function jadeResumeWaiting(deps: JadeDeps = {}): Promise<number> {
  const db = deps.db ?? createAdminClient()
  const settings = await getCopilotSettings(db)
  if (jadeForcedOff() || !settings.enabled || !settings.jadeEnabled) return 0
  const t = (deps.now ?? (() => new Date()))().getTime()
  const { data, error } = await db
    .from('wa_conversations')
    .select('id')
    .eq('status', 'open')
    .lte('last_inbound_at', new Date(t - JADE_RESUME_MS).toISOString())
    .gte('last_inbound_at', new Date(t - JADE_RESUME_MAX_MS).toISOString())
    .order('last_inbound_at', { ascending: true })
    .limit(RESUME_BATCH)
  if (error) throw new Error('lecture des conversations')
  let replied = 0
  for (const { id } of (data ?? []) as { id: string }[]) {
    try {
      const last = (await readThread(db, id, 10)).find((l) => !l.fromMe)
      if (!last || ms(last.sentAt) > t - JADE_RESUME_MS) continue
      const outcome = await jadeOnClientMessage(id, last.id, { ...deps, db }, true)
      if (outcome.status === 'replied') replied++
    } catch (e) {
      console.error('[jade] reprise échouée:', e instanceof Error ? e.message.slice(0, 120) : 'erreur')
    }
  }
  return replied
}
