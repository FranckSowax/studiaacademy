// ============================================
// Jade — appel au modèle (serveur uniquement)
// ============================================
// Jade parle seule aux clients : elle a son propre modèle, distinct de celui
// du copilote (analyse et suggestions). Toujours par OpenRouter.

import { OPENROUTER_COST_UNIT, openRouterChat } from '@/lib/ai/openrouter'
import { copilotMaxTokens, ModelNotConfiguredError, type ChatFn } from '@/lib/copilot/analyze'

const MODELE_PAR_DEFAUT = 'anthropic/claude-sonnet-5.6'
const TIMEOUT_MS = 110_000

/** Modèle OpenRouter de Jade ; JADE_MODEL permet d'en changer sans modifier le code. */
export const jadeModel = () => process.env.JADE_MODEL?.trim() || MODELE_PAR_DEFAUT

/**
 * WHY: Claude Sonnet 5.6 raisonne toujours (`enabled: false` répond 400) et ne
 * prend pas `temperature`. Effort `low` : réponse courte, client qui attend.
 */
export const jadeChat: ChatFn = async (messages) => {
  if (!process.env.OPENROUTER_API_KEY) throw new ModelNotConfiguredError('OPENROUTER_API_KEY non configurée')
  const model = jadeModel()
  const res = await openRouterChat({
    model,
    messages,
    temperature: null,
    maxTokens: copilotMaxTokens(),
    jsonObject: true,
    reasoning: { effort: 'low', exclude: true },
    timeoutMs: TIMEOUT_MS,
  })
  return { content: res.content, usage: res.usage, cost: { amount: res.cost, currency: OPENROUTER_COST_UNIT }, model: `openrouter:${model}` }
}
