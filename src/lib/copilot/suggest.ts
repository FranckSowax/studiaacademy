// ============================================
// Copilote — réponses suggérées (serveur uniquement)
// ============================================
// Trois propositions au plus, une par stratégie, dans la langue du contact.
// Le filtre du code (reply-strategies.ts) est la garantie : la consigne ne
// suffit jamais. Rien n'est envoyé : la proposition choisie va dans la zone
// de réponse. Les textes proposés ne sont pas stockés ; seuls les comptes
// (proposées, écartées par motif, choisies, envoyées telles quelles ou
// modifiées) vont au journal.

import { extractModelJson } from '@/lib/inbox/analysis'
import { getAppConfig } from '@/lib/config/app-config'
import type { InboxIdentity } from '@/lib/inbox/identity'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildNumberedDialogue, dialogueUserMessage } from './analysis-rules'
import { makeChat, ModelNotConfiguredError, type ChatFn } from './analyze'
import { getCopilotPanel } from './panel-state'
import { filterSuggestions, REJECTION_REASONS, STRATEGIES, type RejectionReason, type Strategy } from './reply-strategies'
import { getCopilotSettings, logCopilotEvent } from './service'
import { parseSuggestionCandidates, suggestionSystemPrompt, suggestionUserMessage, USAGE_OUTCOMES, type UsageOutcome } from './suggestion-rules'
import { INTENTS } from './taxonomy'

type Db = ReturnType<typeof createAdminClient>
type Actor = Pick<InboxIdentity, 'id' | 'name'>

export type SuggestSkipCode = 'disabled' | 'not_found' | 'handover' | 'no_client_message' | 'capped' | 'not_configured' | 'unavailable' | 'invalid_response'

export const SUGGEST_SKIP_MESSAGES: Record<SuggestSkipCode, string> = {
  disabled: 'Le copilote est coupé dans les réglages.',
  not_found: 'Conversation introuvable.',
  handover: 'Réclamation : un administrateur reprend la conversation, pas de réponse suggérée.',
  no_client_message: 'Aucun message du client.',
  capped: 'Nombre maximal de suggestions atteint pour cette conversation aujourd’hui.',
  not_configured: 'Le modèle n’est pas configuré (INBOX_COPILOT_MODEL ou INBOX_ANALYSIS_MODEL).',
  unavailable: 'Le modèle ne répond pas pour le moment.',
  invalid_response: 'Le modèle a rendu une réponse inexploitable.',
}

export interface SuggestionView {
  strategy: Strategy
  label: string
  text: string
  /** model : rédigée par le modèle (et filtrée) · copilot : question prioritaire écrite par l'équipe. */
  source: 'model' | 'copilot'
}

export type SuggestOutcome =
  | {
      status: 'ok'
      suggestions: SuggestionView[]
      /** Propositions écartées par le filtre, par motif (libellés). */
      rejected: { reason: RejectionReason; label: string; count: number }[]
      rejectedTotal: number
    }
  | { status: 'skipped'; code: SuggestSkipCode; message: string }

const DAY_MS = 86_400_000
const suggestionChat = makeChat({ reasoning: false })
const skip = (code: SuggestSkipCode): SuggestOutcome => ({ status: 'skipped', code, message: SUGGEST_SKIP_MESSAGES[code] })

/** Vrai si la valeur est une stratégie connue (sans passer par le prototype). */
function isStrategy(value: unknown): value is Strategy {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(STRATEGIES, value)
}

/**
 * Propose des réponses pour une conversation. Ne lève jamais pour un refus
 * ou une panne du modèle : renvoie la raison en clair.
 */
export async function generateSuggestions(
  conversationId: string,
  actor: Actor,
  deps: { db?: Db; chat?: ChatFn; now?: Date } = {},
): Promise<SuggestOutcome> {
  const db = deps.db ?? createAdminClient()
  // Réponses courtes : raisonnement coupé (voir makeChat).
  const chat = deps.chat ?? suggestionChat
  const now = deps.now ?? new Date()
  const settings = await getCopilotSettings(db)
  if (!settings.enabled) return skip('disabled')

  let panel
  try {
    panel = await getCopilotPanel(conversationId, { db })
  } catch {
    return skip('not_found')
  }
  if (!panel.enabled) return skip('disabled')
  if (INTENTS[panel.intent].handover) return skip('handover')

  const { count: today } = await db
    .from('wa_copilot_audit')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .eq('action', 'suggestion.generate')
    .gte('created_at', new Date(now.getTime() - DAY_MS).toISOString())
  if ((today ?? 0) >= settings.suggestionsPerConversationPerDay) return skip('capped')

  const { data: rows } = await db
    .from('wa_messages')
    .select('public_ref, from_me, type, text, sent_at')
    .eq('conversation_id', conversationId)
    .order('sent_at', { ascending: false })
    .limit(settings.analysisMessages)
  const messages = ((rows ?? []) as Record<string, unknown>[]).map((m) => ({
    ref: String(m.public_ref),
    fromMe: m.from_me === true,
    type: String(m.type ?? 'chat'),
    text: typeof m.text === 'string' ? m.text : null,
    sentAt: String(m.sent_at),
  }))
  if (!messages.some((m) => !m.fromMe)) return skip('no_client_message')

  const dialogue = buildNumberedDialogue(messages, settings.analysisMessages)
  const known = [...panel.criteria, ...panel.facts]
    .filter((f) => f.display !== null && (f.state === 'detected' || f.state === 'corrected' || f.state === 'confirmed'))
    .map((f) => `${f.label} : ${f.display}`)

  let content: string
  try {
    const call = await chat([
      { role: 'system', content: suggestionSystemPrompt(getAppConfig().brand.name) },
      {
        role: 'user',
        content: dialogueUserMessage(
          suggestionUserMessage(
            {
              intentLabel: panel.intentLabel,
              language: panel.language,
              known,
              nextQuestion: panel.qualification.nextQuestion,
              objections: panel.objections,
              teamWroteLast: dialogue.lineFromMe.at(-1) === true,
            },
            dialogue.text,
          ),
          now,
        ),
      },
    ])
    content = call.content
  } catch (error) {
    if (error instanceof ModelNotConfiguredError) return skip('not_configured')
    console.error('[copilot-suggest] modèle indisponible:', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    return skip('unavailable')
  }

  const raw = extractModelJson(content)
  // Le plafond compte les tentatives : une réponse inexploitable a été payée.
  if (!raw) {
    await logCopilotEvent({ actor, action: 'suggestion.generate', conversationId, details: { ok: false } }, db)
    return skip('invalid_response')
  }

  const result = filterSuggestions(parseSuggestionCandidates(raw))
  const rejected = (Object.entries(result.rejected) as [RejectionReason, number][]).map(([reason, count]) => ({
    reason,
    label: REJECTION_REASONS[reason],
    count,
  }))
  await logCopilotEvent(
    {
      actor,
      action: 'suggestion.generate',
      conversationId,
      details: {
        ok: true,
        kept: result.kept.length,
        rejected: result.rejectedTotal,
        ...Object.fromEntries(rejected.map((r) => [`rejected_${r.reason}`, r.count])),
      },
    },
    db,
  )
  const suggestions: SuggestionView[] = result.kept.map((k) => ({
    strategy: k.strategy,
    label: STRATEGIES[k.strategy].label,
    text: k.text,
    source: 'model',
  }))
  // WHY: certains modèles omettent « qualifier » même quand une information
  // manque (vu en recette). La question prioritaire, écrite par l'équipe dans
  // qualification.ts, comble le manque : elle ne contient aucun interdit.
  const question = panel.qualification.nextQuestion
  if (question && !suggestions.some((s) => s.strategy === 'qualify')) {
    suggestions.unshift({ strategy: 'qualify', label: STRATEGIES.qualify.label, text: question, source: 'copilot' })
  }
  return {
    status: 'ok',
    suggestions,
    rejected,
    rejectedTotal: result.rejectedTotal,
  }
}

/**
 * Inscrit l'usage d'une suggestion : choisie, puis envoyée telle quelle ou
 * modifiée. Entrée invalide → false, rien n'est écrit.
 */
export async function recordSuggestionUsage(
  conversationId: string,
  actor: Actor,
  raw: unknown,
  deps: { db?: Db } = {},
): Promise<boolean> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  if (!isStrategy(r.strategy)) return false
  if (!USAGE_OUTCOMES.includes(r.outcome as UsageOutcome)) return false
  await logCopilotEvent(
    { actor, action: 'suggestion.use', conversationId, details: { strategy: r.strategy, outcome: String(r.outcome) } },
    deps.db ?? createAdminClient(),
  )
  return true
}
