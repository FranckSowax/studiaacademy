// ============================================
// Jade — règles de décision (pur)
// ============================================
// Quand Jade répond, quand elle se tait, et comment relire ce que le modèle
// propose. Le filtre d'interdits du copilote (forbiddenReason) reste la
// garantie : un texte refusé n'est jamais envoyé, la conversation revient à
// l'équipe.

import { isPoliteness } from '@/lib/inbox/politeness'
import { forbiddenReason, type RejectionReason } from '@/lib/copilot/reply-strategies'
import type { InboxIdentity } from '@/lib/inbox/identity'
import { DATES_ALERT_REPEAT_TEXT, DATES_ALERT_TEXT, HANDOVER_TEXT, JADE_MAX_LENGTH, JADE_MAX_OFFERS } from './prompt'

/** Auteur des messages de Jade dans wa_messages.sent_by et le journal. */
export const JADE_IDENTITY: InboxIdentity = { id: 'jade', name: 'Jade', role: 'collab' }

/** Attente avant de répondre : le client écrit souvent en plusieurs messages. */
export const JADE_DEBOUNCE_MS = 8_000

/** Arrêt d'urgence par variable d'environnement : JADE_DISABLED=true. */
export function jadeForcedOff(env: Record<string, string | undefined> = process.env): boolean {
  return /^(1|true|yes|oui)$/i.test(env.JADE_DISABLED?.trim() ?? '')
}

export const HANDOVER_REASONS = [
  'plainte',
  'paiement',
  'remise',
  'entreprise',
  'prise_en_charge',
  'hors_catalogue',
  'incertain',
  'demande_humain',
  'filtre',
  'autre',
] as const
export type HandoverReason = (typeof HANDOVER_REASONS)[number]

export type JadeDecision =
  | { action: 'reply'; text: string; offers: string[] }
  | { action: 'handover'; text: string; reason: HandoverReason }
  | { action: 'stop'; text: string }
  | { action: 'none' }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/**
 * Relit la réponse du modèle. Une réponse illisible devient un passage de
 * main « incertain » : dans le doute, un humain reprend.
 *
 * @example
 * parseJadeDecision({ action: 'reply', text: 'Bonjour', offers: [] }) // { action: 'reply', text: 'Bonjour', offers: [] }
 */
export function parseJadeDecision(raw: unknown): JadeDecision {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
  if (!r) return { action: 'handover', text: HANDOVER_TEXT, reason: 'incertain' }
  const text = str(r.text)
  switch (r.action) {
    case 'none':
      return { action: 'none' }
    case 'stop':
      return { action: 'stop', text }
    case 'handover': {
      const reason = HANDOVER_REASONS.includes(r.reason as HandoverReason) ? (r.reason as HandoverReason) : 'autre'
      return { action: 'handover', text, reason }
    }
    case 'reply': {
      const offers = Array.isArray(r.offers) ? [...new Set(r.offers.filter((k): k is string => typeof k === 'string'))].slice(0, JADE_MAX_OFFERS) : []
      if (!text && offers.length === 0) return { action: 'none' }
      return { action: 'reply', text, offers }
    }
    default:
      return { action: 'handover', text: HANDOVER_TEXT, reason: 'incertain' }
  }
}

/** Raison pour laquelle un texte de Jade ne peut pas partir, ou null. */
export function jadeTextProblem(text: string): RejectionReason | null {
  if (!text.trim()) return 'empty'
  if (text.length > JADE_MAX_LENGTH) return 'too_long'
  return forbiddenReason(text)
}

/**
 * Texte du passage de main : celui du modèle s'il passe le filtre, sinon la
 * phrase par défaut.
 */
export function handoverText(proposed: string): string {
  return proposed && !jadeTextProblem(proposed) ? proposed : HANDOVER_TEXT
}

export interface ThreadLine {
  id: string
  fromMe: boolean
  sentBy: string | null
  text: string | null
  sentAt: string
}

export type SkipReason =
  | 'disabled'
  | 'not_latest'
  | 'already_answered'
  | 'human_active'
  | 'handed_over'
  | 'stopped'
  | 'no_text'
  | 'politeness'
  | 'capped'

/**
 * Message prérempli des boutons « Me prévenir » des pages concours
 * (LigneConcours.tsx et concours/[slug]/page.tsx).
 *
 * @example
 * isDatesAlertRequest('Bonjour, prévenez-moi quand les dates seront publiées : ENA Gabon') // true
 */
export function isDatesAlertRequest(text: string | null): boolean {
  return /^\s*bonjour,?\s+pr[ée]venez-moi\s+(?:quand les dates seront publi[ée]es|de la prochaine session)\s*:/i.test((text ?? '').normalize('NFC'))
}

/**
 * Réponse fixe à une demande d'alerte, plus courte si la réponse complète a
 * été donnée depuis `since`. null : ce n'est pas une demande d'alerte, ou une
 * autre question du client attend encore (le modèle répond alors à tout).
 */
export function datesAlertReply(messageId: string, lines: readonly ThreadLine[], since: Date, handedOver: boolean): string | null {
  const sorted = [...lines].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
  const index = sorted.findIndex((l) => l.id === messageId)
  if (index < 0 || !isDatesAlertRequest(sorted[index].text)) return null
  // Après un passage de main, les autres questions sont déjà chez l'équipe.
  if (!handedOver) {
    for (let i = index - 1; i >= 0 && !sorted[i].fromMe; i--) if (!isDatesAlertRequest(sorted[i].text)) return null
  }
  const given = sorted.some((l) => l.fromMe && l.text?.trim() === DATES_ALERT_TEXT && new Date(l.sentAt).getTime() >= since.getTime())
  return given ? DATES_ALERT_REPEAT_TEXT : DATES_ALERT_TEXT
}

export interface TurnInput {
  /** Message du client qui a déclenché Jade. */
  messageId: string
  /** Derniers messages, dans n'importe quel ordre. */
  lines: readonly ThreadLine[]
  now: Date
  /** Heures de silence de Jade après un message d'un humain de l'équipe ou un passage de main. */
  quietHours: number
  /** Dernier passage de main de Jade dans la conversation (ISO), ou null. */
  lastHandoverAt: string | null
  /** Le client a demandé à ne plus être contacté. */
  stopped: boolean
  /** Réponses de Jade dans les dernières 24 h, et plafond. */
  repliesToday: number
  maxRepliesPerDay: number
}

/**
 * Jade doit-elle répondre à ce message ? Renvoie la raison de se taire, ou null.
 *
 * @example
 * turnSkipReason({ messageId: 'm1', lines: [{ id: 'm1', fromMe: false, sentBy: null, text: 'Bonjour', sentAt }], … }) // null
 */
export function turnSkipReason(input: TurnInput): SkipReason | null {
  if (input.stopped) return 'stopped'
  const sorted = [...input.lines].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
  const lastClient = [...sorted].reverse().find((l) => !l.fromMe)
  // WHY: le client écrit souvent en plusieurs fois ; seul le dernier message déclenche une réponse.
  if (!lastClient || lastClient.id !== input.messageId) return 'not_latest'
  const after = sorted.slice(sorted.indexOf(lastClient) + 1)
  if (after.some((l) => l.fromMe)) return 'already_answered'

  const quietSince = input.now.getTime() - input.quietHours * 3_600_000
  // Un humain de l'équipe (interface ou téléphone) a écrit récemment : il a la main.
  if (sorted.some((l) => l.fromMe && l.sentBy !== JADE_IDENTITY.id && new Date(l.sentAt).getTime() >= quietSince)) return 'human_active'
  if (input.lastHandoverAt && new Date(input.lastHandoverAt).getTime() >= quietSince) return 'handed_over'

  if (!lastClient.text?.trim()) return 'no_text'
  const previous = sorted.slice(0, sorted.indexOf(lastClient)).reverse().find((l) => l.fromMe)
  if (previous && isPoliteness(lastClient.text)) return 'politeness'
  if (input.repliesToday >= input.maxRepliesPerDay) return 'capped'
  return null
}
