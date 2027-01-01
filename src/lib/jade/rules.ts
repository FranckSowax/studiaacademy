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
import { AGENT_TERMINAL } from '@/lib/agent-messagerie/identite'
import { HANDOVER_TEXT, JADE_MAX_LENGTH, JADE_MAX_OFFERS } from './prompt'

/** Auteur des messages de Jade dans wa_messages.sent_by et le journal. */
export const JADE_IDENTITY: InboxIdentity = { id: 'jade', name: 'Jade', role: 'collab' }

/** Attente avant de répondre : le client écrit souvent en plusieurs messages. */
export const JADE_DEBOUNCE_MS = 8_000

/** Le client attend depuis ce délai sans réponse de l'équipe : Jade reprend la conversation. */
export const JADE_RESUME_MS = 30 * 60_000
/** Au-delà, Jade ne reprend plus d'elle-même : la conversation est restée trop longtemps sans suite. */
export const JADE_RESUME_MAX_MS = 6 * 3_600_000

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

/** Motifs réservés à l'équipe : Jade ne reprend pas tant qu'une personne n'a pas répondu. */
const TEAM_ONLY = new Set<string>(['plainte', 'paiement', 'remise', 'entreprise', 'prise_en_charge', 'demande_humain'] satisfies HandoverReason[])

/** Dernière transmission à l'équipe, par Jade ou par l'agent du Terminal. */
export interface Handover {
  at: string
  teamOnly: boolean
}

export interface JournalEntry {
  action: string
  at: string
  details: Record<string, unknown>
}

/**
 * Ce que le journal d'une conversation dit à Jade : dernière transmission,
 * dernière reprise suivie d'une réponse, dernière tentative de reprise.
 * L'agent du Terminal ne transmet que des sujets réservés à l'équipe.
 */
export function readJournal(entries: readonly JournalEntry[]): { handover: Handover | null; resumedAt: string | null; resumeTriedAt: string | null } {
  const sorted = [...entries].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  const handover = sorted.find((e) => e.action === 'jade.handover' || e.action === 'agent.handover')
  const resumes = sorted.filter((e) => e.action === 'jade.resume')
  return {
    handover: handover ? { at: handover.at, teamOnly: handover.action === 'agent.handover' || TEAM_ONLY.has(String(handover.details.reason)) } : null,
    resumedAt: resumes.find((e) => e.details.result === 'replied')?.at ?? null,
    resumeTriedAt: resumes[0]?.at ?? null,
  }
}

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
 * Le message est-il une demande d'alerte à laquelle le serveur répond seul ?
 * Non si une autre question du client attend encore : le modèle répond alors à tout.
 */
export function answersAlertDirectly(messageId: string, lines: readonly ThreadLine[], handedOver: boolean): boolean {
  const sorted = [...lines].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
  const index = sorted.findIndex((l) => l.id === messageId)
  if (index < 0 || !isDatesAlertRequest(sorted[index].text)) return false
  // Après un passage de main, les autres questions sont déjà chez l'équipe.
  if (handedOver) return true
  for (let i = index - 1; i >= 0 && !sorted[i].fromMe; i--) if (!isDatesAlertRequest(sorted[i].text)) return false
  return true
}

const AUTOMATED = new Set<string | null>([JADE_IDENTITY.id, AGENT_TERMINAL.id])

export interface TurnInput {
  /** Message du client qui a déclenché Jade. */
  messageId: string
  /** Derniers messages, dans n'importe quel ordre. */
  lines: readonly ThreadLine[]
  now: Date
  /** Heures de silence de Jade après un message d'un humain de l'équipe ou un passage de main. */
  quietHours: number
  /** Dernière transmission à l'équipe dans la conversation, ou null. */
  handover: Handover | null
  /** Dernière reprise par Jade (ISO) : ce qui la faisait taire avant ne compte plus. */
  resumedAt?: string | null
  /** Passage de reprise : le client attend depuis JADE_RESUME_MS sans réponse de l'équipe. */
  resume?: boolean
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

  const time = (iso: string) => new Date(iso).getTime()
  const resumedAt = input.resumedAt ? time(input.resumedAt) : 0
  const silences = (at: number) => at >= input.now.getTime() - input.quietHours * 3_600_000 && at > resumedAt
  // Un humain de l'équipe (interface ou téléphone) a écrit récemment : il a la main.
  // L'agent du Terminal n'est pas un humain : si le Mac s'arrête, Jade doit pouvoir reprendre.
  const humanAt = Math.max(0, ...sorted.filter((l) => l.fromMe && !AUTOMATED.has(l.sentBy)).map((l) => time(l.sentAt)))
  if (!input.resume && silences(humanAt)) return 'human_active'
  if (input.handover && silences(time(input.handover.at))) {
    // À la reprise, seul un sujet réservé à l'équipe et resté sans réponse d'une personne arrête Jade.
    if (!input.resume || (input.handover.teamOnly && humanAt < time(input.handover.at))) return 'handed_over'
  }

  if (!lastClient.text?.trim()) return 'no_text'
  const previous = sorted.slice(0, sorted.indexOf(lastClient)).reverse().find((l) => l.fromMe)
  if (previous && isPoliteness(lastClient.text)) return 'politeness'
  if (input.repliesToday >= input.maxRepliesPerDay) return 'capped'
  return null
}
