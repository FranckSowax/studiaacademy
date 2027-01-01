// ============================================
// Copilote — journal d'audit : actions et détails autorisés (pur)
// ============================================
// Le journal dit qui a fait quoi sur quelle conversation. Il ne contient
// jamais le corps d'un message ni de donnée personnelle superflue : les
// détails sont nettoyés ici avant toute écriture.

export const AUDIT_ACTIONS = {
  'settings.update': 'Réglages du copilote modifiés',
  'analysis.run': 'Analyse lancée',
  'field.correct': 'Information corrigée',
  'field.confirm': 'Information confirmée',
  'field.clear': 'Information effacée',
  'field.reset': 'Information rendue à l’analyse',
  'intent.force': 'Intention corrigée',
  'stage.change': 'Étape changée',
  'suggestion.generate': 'Réponses suggérées demandées',
  'suggestion.use': 'Réponse suggérée utilisée',
  send: 'Envoi depuis le copilote',
  'task.create': 'Tâche créée',
  'task.done': 'Tâche terminée',
  'task.cancel': 'Tâche annulée',
  'company.link': 'Dossier entreprise relié',
  transfer: 'Conversation transférée',
  'jade.reply': 'Jade a répondu',
  'jade.handover': 'Jade a passé la main',
  'jade.resume': 'Jade a repris une conversation restée sans réponse',
  'jade.stop': 'Le client ne veut plus être contacté (Jade)',
  'jade.blocked': 'Réponse de Jade bloquée par le filtre',
  'agent.reply': 'L’agent du Terminal a répondu',
  'agent.handover': 'L’agent du Terminal a transmis à l’équipe',
  'agent.close': 'L’agent du Terminal a classé sans répondre',
} as const

export type AuditAction = keyof typeof AUDIT_ACTIONS

export function isAuditAction(value: unknown): value is AuditAction {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(AUDIT_ACTIONS, value)
}

/**
 * Clés jamais journalisées : celles qui SONT un contenu (text, message…) et
 * celles qui FINISSENT par une donnée personnelle (phone, fullName, email…).
 * WHY: pas de recherche « contient » — elle écarterait des réglages légitimes
 * comme analysisMessages.
 */
const CONTENT_KEY = /^(?:text|body|content|message|messages|caption|preview|note)$/i
const PERSONAL_KEY = /(?:phone|telephone|email|mail|name|nom|prenom|address|adresse)$/i
const MAX_KEYS = 12
const MAX_STRING = 80

export type AuditDetails = Record<string, string | number | boolean | null>

/**
 * Nettoie les détails d'une entrée : valeurs simples seulement (texte court,
 * nombre, booléen), clés interdites retirées, 12 clés au plus.
 *
 * @example
 * sanitizeAuditDetails({ key: 'format', text: 'Bonjour…', to: 'online', nested: {} })
 * // { key: 'format', to: 'online' }
 */
export function sanitizeAuditDetails(raw: unknown): AuditDetails {
  const out: AuditDetails = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_KEYS) break
    if (!/^[a-zA-Z][\w.]{0,40}$/.test(key) || CONTENT_KEY.test(key) || PERSONAL_KEY.test(key)) continue
    if (value === null || typeof value === 'boolean') out[key] = value
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value
    else if (typeof value === 'string') out[key] = value.replace(/\s+/g, ' ').trim().slice(0, MAX_STRING)
  }
  return out
}
