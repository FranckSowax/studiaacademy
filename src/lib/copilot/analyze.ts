// ============================================
// Copilote — analyse v2 d'une conversation (serveur uniquement)
// ============================================
// Réutilise le fournisseur déjà configuré pour la qualification v1
// (analysisSettings : OpenRouter ou Mistral). Variable facultative :
//   INBOX_COPILOT_MODEL       identifiant du modèle pour le copilote (sinon INBOX_ANALYSIS_MODEL)
//   INBOX_COPILOT_MAX_TOKENS  plafond de jetons de sortie (défaut 6000)
// Les dépendances (base, appel au modèle, horloge) sont injectables pour les tests.

import { OPENROUTER_COST_UNIT, openRouterChat } from '@/lib/ai/openrouter'
import { computeAnalysisCost, extractModelJson } from '@/lib/inbox/analysis'
import { analysisSettings } from '@/lib/inbox/analyze'
import type { InboxIdentity } from '@/lib/inbox/identity'
import { mistralChatWithUsage, type MistralModel } from '@/lib/mistral/client'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildNumberedDialogue, copilotSystemPrompt, dialogueUserMessage, validateCopilotAnalysis } from './analysis-rules'
import { acquireAnalysisLock, getCopilotSettings, logCopilotEvent, releaseAnalysisLock } from './service'
import { COPILOT_SCHEMA_VERSION } from './taxonomy'

type Db = ReturnType<typeof createAdminClient>

export interface ModelCall {
  content: string
  usage: { promptTokens: number; completionTokens: number } | null
  cost: { amount: number | null; currency: string | null }
  /** « fournisseur:modèle », enregistré avec l'analyse. */
  model: string
}

export type ChatFn = (messages: { role: 'system' | 'user'; content: string }[]) => Promise<ModelCall>

/** Le modèle n'est pas configuré : distinct d'une panne, dit en clair à l'écran. */
export class ModelNotConfiguredError extends Error {}

export type SkipCode =
  | 'disabled'
  | 'not_found'
  | 'no_client_message'
  | 'capped'
  | 'locked'
  | 'not_configured'
  | 'unavailable'
  | 'invalid_response'
  | 'storage'

export const SKIP_MESSAGES: Record<SkipCode, string> = {
  disabled: 'Le copilote est coupé dans les réglages.',
  not_found: 'Conversation introuvable.',
  no_client_message: 'Aucun message du client à analyser.',
  capped: 'Nombre maximal d’analyses atteint pour cette conversation aujourd’hui.',
  locked: 'Analyse déjà en cours.',
  not_configured: 'Le modèle n’est pas configuré (INBOX_COPILOT_MODEL ou INBOX_ANALYSIS_MODEL).',
  unavailable: 'Le modèle ne répond pas pour le moment.',
  invalid_response: 'Le modèle a rendu une réponse inexploitable.',
  storage: 'Analyse faite mais non enregistrée.',
}

export type CopilotAnalyzeOutcome = { status: 'analyzed' } | { status: 'skipped'; code: SkipCode }

/**
 * Plafond de jetons de sortie du copilote.
 * WHY: les modèles qui « raisonnent » dépensent 2 000 jetons et plus avant
 * d'écrire le JSON (mesuré sur z-ai/glm-4.7-flash) ; le plafond de la v1
 * (3 000) coupait la réponse sur une vraie conversation.
 */
export function copilotMaxTokens(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.INBOX_COPILOT_MAX_TOKENS)
  return Number.isInteger(n) && n >= 1000 && n <= 32000 ? n : 6000
}

/** Délai d'attente d'un appel au modèle, sous la durée maximale des routes (120 s). */
const MODEL_TIMEOUT_MS = 110_000

/**
 * Fabrique l'appel au modèle avec le fournisseur de la messagerie.
 * `reasoning: false` coupe le raisonnement (OpenRouter `enabled: false`).
 * WHY: pour les réponses suggérées, z-ai/glm-4.7-flash avec raisonnement
 * dépassait 115 s sans rien écrire ; sans raisonnement, 34 s et un JSON valide.
 */
export function makeChat(options: { reasoning: boolean }): ChatFn {
  return async (messages) => {
    const settings = { ...analysisSettings(), maxTokens: copilotMaxTokens() }
    const model = process.env.INBOX_COPILOT_MODEL?.trim() || settings.model
    if (settings.provider === 'openrouter') {
      if (!model || !process.env.OPENROUTER_API_KEY) throw new ModelNotConfiguredError('openrouter')
      const res = await openRouterChat({
        model,
        messages,
        temperature: 0.1,
        maxTokens: settings.maxTokens,
        jsonObject: true,
        reasoning: options.reasoning ? { effort: 'low', exclude: true } : { enabled: false },
        timeoutMs: MODEL_TIMEOUT_MS,
      })
      return {
        content: res.content,
        usage: res.usage,
        cost: res.cost !== null ? { amount: res.cost, currency: OPENROUTER_COST_UNIT } : computeAnalysisCost(res.usage, settings.pricing),
        model: `openrouter:${model}`,
      }
    }
    if (!process.env.MISTRAL_API_KEY) throw new ModelNotConfiguredError('mistral')
    const res = await mistralChatWithUsage({
      model: (model ?? 'mistral-small-latest') as MistralModel,
      temperature: 0.1,
      maxTokens: settings.maxTokens,
      jsonMode: true,
      messages,
    })
    return { content: res.content, usage: res.usage, cost: computeAnalysisCost(res.usage, settings.pricing), model: `mistral:${model}` }
  }
}

/** Appel au modèle pour l'analyse : raisonnement court (l'extraction y gagne). */
export const defaultChat: ChatFn = makeChat({ reasoning: true })

const DAY_MS = 86_400_000

/**
 * Analyse une conversation pour le copilote : intention, critères, faits
 * sourcés, preuves. Jamais deux fois en même temps (verrou), dans la limite
 * du réglage par conversation et par jour. Ne lève jamais : renvoie la
 * raison d'un refus, et la dernière analyse connue reste affichée.
 */
export async function analyzeForCopilot(
  conversationId: string,
  actor: Pick<InboxIdentity, 'id' | 'name'>,
  deps: { db?: Db; chat?: ChatFn; now?: Date } = {},
): Promise<CopilotAnalyzeOutcome> {
  const db = deps.db ?? createAdminClient()
  const chat = deps.chat ?? defaultChat
  const now = deps.now ?? new Date()
  const settings = await getCopilotSettings(db)
  if (!settings.enabled) return { status: 'skipped', code: 'disabled' }

  const { data: conv } = await db.from('wa_conversations').select('id').eq('id', conversationId).maybeSingle()
  if (!conv) return { status: 'skipped', code: 'not_found' }

  const { count: inbound } = await db
    .from('wa_messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .eq('from_me', false)
  if (!inbound) return { status: 'skipped', code: 'no_client_message' }

  const { count: today } = await db
    .from('wa_copilot_audit')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .eq('action', 'analysis.run')
    .gte('created_at', new Date(now.getTime() - DAY_MS).toISOString())
  if ((today ?? 0) >= settings.analysesPerConversationPerDay) return { status: 'skipped', code: 'capped' }

  if (!(await acquireAnalysisLock(conversationId, settings.lockSeconds, now, db))) return { status: 'skipped', code: 'locked' }

  const log = (details: Record<string, unknown>) =>
    logCopilotEvent({ actor, action: 'analysis.run', conversationId, details }, db)

  try {
    const { data: rows } = await db
      .from('wa_messages')
      .select('public_ref, from_me, type, text, sent_at')
      .eq('conversation_id', conversationId)
      .order('sent_at', { ascending: false })
      .limit(settings.analysisMessages)
    const dialogue = buildNumberedDialogue(
      ((rows ?? []) as Record<string, unknown>[]).map((m) => ({
        ref: String(m.public_ref),
        fromMe: m.from_me === true,
        type: String(m.type ?? 'chat'),
        text: typeof m.text === 'string' ? m.text : null,
        sentAt: String(m.sent_at),
      })),
      settings.analysisMessages,
    )

    let call: ModelCall
    try {
      call = await chat([
        { role: 'system', content: copilotSystemPrompt() },
        { role: 'user', content: dialogueUserMessage(dialogue.text, now) },
      ])
    } catch (error) {
      if (error instanceof ModelNotConfiguredError) return { status: 'skipped', code: 'not_configured' }
      console.error('[copilot-analyze] modèle indisponible:', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
      return { status: 'skipped', code: 'unavailable' }
    }

    const raw = extractModelJson(call.content)
    if (!raw) {
      // Compte dans le plafond : une réponse inexploitable a été payée.
      await log({ ok: false, code: 'invalid_response' })
      return { status: 'skipped', code: 'invalid_response' }
    }
    const analysis = validateCopilotAnalysis(raw, dialogue.lineRefs, dialogue.lineFromMe)

    const { error } = await db.from('wa_copilot_analyses').upsert(
      {
        conversation_id: conversationId,
        schema_version: COPILOT_SCHEMA_VERSION,
        result: analysis,
        model: call.model,
        analyzed_message_id: dialogue.lineRefs.at(-1) ?? null,
        input_tokens: call.usage?.promptTokens ?? null,
        output_tokens: call.usage?.completionTokens ?? null,
        cost_amount: call.cost.amount,
        cost_currency: call.cost.currency,
      },
      { onConflict: 'conversation_id' },
    )
    if (error) {
      console.error('[copilot-analyze] enregistrement impossible:', error.code ?? 'erreur')
      return { status: 'skipped', code: 'storage' }
    }
    await db.from('wa_conversations').update({ copilot_intent: analysis.intent }).eq('id', conversationId)
    await log({ ok: true, intent: analysis.intent, confidence: analysis.confidence, facts: analysis.facts.length })
    return { status: 'analyzed' }
  } finally {
    await releaseAnalysisLock(conversationId, db)
  }
}
