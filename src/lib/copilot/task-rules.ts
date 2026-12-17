// ============================================
// Copilote — tâches et relances (pur)
// ============================================
// Une relance n'est jamais envoyée par le serveur : c'est une tâche datée
// qui porte un brouillon. Un humain l'ouvre, relit et clique « Envoyer ».
// Elle est annulée d'elle-même quand le client répond. Source : prompt
// maître §6 (tâches) et « Ce que tu ne fais pas », profil §5 (socle).

export const TASK_KINDS = {
  follow_up: { label: 'Relance', defaultHours: null as number | null },
  appointment: { label: 'Rendez-vous', defaultHours: 24 },
  verification: { label: 'Vérification', defaultHours: 4 },
  transfer: { label: 'Transfert', defaultHours: 4 },
} as const

export type TaskKind = keyof typeof TASK_KINDS
export const TASK_KIND_KEYS = Object.keys(TASK_KINDS) as TaskKind[]

export const TASK_STATUSES = { open: 'À faire', done: 'Faite', cancelled: 'Annulée' } as const
export type TaskStatus = keyof typeof TASK_STATUSES

/** Pourquoi une tâche a été fermée. */
export const CLOSE_REASONS = {
  done: 'Faite',
  cancelled: 'Annulée',
  client_replied: 'Le client a répondu',
} as const
export type CloseReason = keyof typeof CLOSE_REASONS

export const TASK_LABEL_MAX = 140
export const TASK_DRAFT_MAX = 2000
/** Échéance au plus un an plus tard ; jusqu'à 10 minutes dans le passé (saisie lente). */
const MAX_AHEAD_MS = 366 * 24 * 3600_000
const MAX_BEHIND_MS = 10 * 60_000
/** Fenêtre lue pour « Mes actions du jour » : couvre la fin du jour local dans tout fuseau. */
export const TODAY_WINDOW_MS = 36 * 3600_000

/** Brouillon proposé pour une relance : neutre, sans prix, date ni lien. */
export const DEFAULT_FOLLOW_UP_DRAFT =
  'Bonjour, je reviens vers vous au sujet de votre demande. Avez-vous pu y réfléchir ? Je reste disponible pour répondre à vos questions.'

export function isTaskKind(value: unknown): value is TaskKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TASK_KINDS, value)
}

/**
 * Échéance proposée selon le type. Une relance suit le réglage
 * « délai avant qu'une relance soit due » (followUpAfterHours).
 *
 * @example
 * defaultDueAt('follow_up', new Date('2026-12-17T10:00:00Z'), 48) // '2026-12-19T10:00:00.000Z'
 */
export function defaultDueAt(kind: TaskKind, now: Date, followUpAfterHours: number): string {
  const hours = TASK_KINDS[kind].defaultHours ?? followUpAfterHours
  return new Date(now.getTime() + hours * 3600_000).toISOString()
}

export interface TaskInput {
  kind: TaskKind
  dueAt: string
  label: string | null
  draft: string | null
  assigneeId: string | null
}

export type TaskInputResult = { ok: true; value: TaskInput } | { ok: false; reason: string }

/**
 * Relit une demande de création de tâche. Le brouillon n'existe que pour
 * une relance (les autres types n'envoient rien au client).
 */
export function validateTaskInput(raw: unknown, now: Date): TaskInputResult {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'demande invalide' }
  const r = raw as Record<string, unknown>
  if (!isTaskKind(r.kind)) return { ok: false, reason: 'type de tâche inconnu' }
  if (typeof r.dueAt !== 'string') return { ok: false, reason: 'échéance manquante' }
  const due = new Date(r.dueAt)
  if (Number.isNaN(due.getTime())) return { ok: false, reason: 'échéance invalide' }
  const delta = due.getTime() - now.getTime()
  if (delta < -MAX_BEHIND_MS) return { ok: false, reason: 'échéance déjà passée' }
  if (delta > MAX_AHEAD_MS) return { ok: false, reason: 'échéance à plus d’un an' }

  const label = typeof r.label === 'string' ? r.label.trim() : ''
  if (label.length > TASK_LABEL_MAX) return { ok: false, reason: `intitulé de ${TASK_LABEL_MAX} caractères au plus` }

  let draft: string | null = null
  if (r.kind === 'follow_up') {
    draft = typeof r.draft === 'string' ? r.draft.trim() : ''
    if (!draft) return { ok: false, reason: 'une relance porte son brouillon' }
    if (draft.length > TASK_DRAFT_MAX) return { ok: false, reason: `brouillon de ${TASK_DRAFT_MAX} caractères au plus` }
  }

  const assigneeId = typeof r.assigneeId === 'string' && r.assigneeId.trim() ? r.assigneeId.trim().slice(0, 64) : null
  return { ok: true, value: { kind: r.kind, dueAt: due.toISOString(), label: label || null, draft, assigneeId } }
}

/**
 * Une relance ouverte tombe dès que le client a écrit après sa création :
 * relancer quelqu'un qui vient de répondre serait déplacé.
 */
export function cancelledByReply(
  task: { kind: string; status: string; created_at: string },
  lastInboundAt: string | null,
): boolean {
  if (task.kind !== 'follow_up' || task.status !== 'open' || !lastInboundAt) return false
  return new Date(lastInboundAt).getTime() > new Date(task.created_at).getTime()
}

const dayFormats = new Map<string, Intl.DateTimeFormat>()
function localDay(d: Date, timeZone: string): string {
  let f = dayFormats.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    dayFormats.set(timeZone, f)
  }
  return f.format(d)
}

export type DueBucket = 'overdue' | 'today' | 'later'
export const DUE_BUCKETS: Record<DueBucket, string> = { overdue: 'En retard', today: 'Aujourd’hui', later: 'Plus tard' }

/**
 * Rangement d'une échéance pour « Mes actions du jour », dans le fuseau de
 * l'entreprise (une échéance à 23 h à Libreville est « aujourd'hui »).
 *
 * @example
 * dueBucket('2026-12-17T22:00:00Z', new Date('2026-12-17T10:00:00Z'), 'Africa/Libreville') // 'today'
 */
export function dueBucket(dueAt: string, now: Date, timeZone: string): DueBucket {
  const due = new Date(dueAt)
  if (due.getTime() < now.getTime()) return 'overdue'
  return localDay(due, timeZone) === localDay(now, timeZone) ? 'today' : 'later'
}
