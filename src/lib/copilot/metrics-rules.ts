// ============================================
// Copilote — mesures des trente derniers jours (pur)
// ============================================
// Dit quand le copilote ne colle plus à l'activité : intentions incertaines
// ou corrigées, informations souvent reprises, suggestions écartées ou
// réécrites. Les pistes PROPOSENT une révision à un humain ; rien ne modifie
// la taxonomie, les règles ni les consignes. Aucun contenu de message.

import { CRITERIA_LABELS } from './criteria'
import { FACTS } from './facts'
import { LOST, PIPELINES, stageLabel, type PipelineId } from './pipeline'
import { REJECTION_REASONS } from './reply-strategies'
import { INTENTS, isIntent } from './taxonomy'

export const METRICS_DAYS = 30

export interface AuditRow {
  action: string
  conversation_id: string | null
  details: Record<string, unknown> | null
  created_at: string
}

export interface TaskRowLite {
  kind: string
  status: string
  close_reason: string | null
  closed_by: string | null
  assignee_id: string | null
}

export interface StageRow {
  copilot_pipeline: string | null
  copilot_stage: string | null
  copilot_lost_reason: string | null
}

export interface Count {
  key: string
  label: string
  count: number
}

export interface CopilotMetrics {
  analyses: { run: number; failed: number; conversations: number }
  intents: Count[]
  /** Conversations dont la dernière analyse est « incertaine ». */
  uncertain: { count: number; share: number | null }
  corrections: { conversations: number; share: number | null; intentsTo: Count[]; fields: Count[]; confirmed: number }
  suggestions: {
    requests: number
    kept: number
    rejected: number
    rejectedShare: number | null
    reasons: Count[]
    chosen: number
    sentAsIs: number
    sentModified: number
    modifiedShare: number | null
  }
  stages: { changes: number; followedSuggestion: number; current: Count[]; lostReasons: Count[] }
  tasks: { created: number; done: number; open: number; cancelled: number; clientReplied: number }
  transfers: { requested: number; accepted: number; declined: number; open: number }
  hints: string[]
}

/** En dessous de ce volume, une part en pourcentage ne veut rien dire. */
export const MIN_VOLUME = 20

const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function tally(keys: string[], label: (key: string) => string): Count[] {
  const counts = new Map<string, number>()
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1)
  return [...counts].map(([key, count]) => ({ key, label: label(key), count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
}

function has<T extends object>(o: T, key: string): key is string & keyof T {
  return Object.prototype.hasOwnProperty.call(o, key)
}

const intentLabel = (key: string) => (isIntent(key) ? INTENTS[key].label : key)

function fieldLabel(key: string): string {
  if (has(CRITERIA_LABELS, key)) return CRITERIA_LABELS[key]
  return has(FACTS, key) ? FACTS[key].label : key
}

export function aggregateMetrics(input: { audit: AuditRow[]; tasks: TaskRowLite[]; stages: StageRow[] }): CopilotMetrics {
  const d = (r: AuditRow) => r.details ?? {}
  const of = (...actions: string[]) => input.audit.filter((r) => actions.includes(r.action))

  // Dernière analyse réussie de chaque conversation.
  const runs = of('analysis.run')
  const latest = new Map<string, AuditRow>()
  for (const r of runs) {
    if (d(r).ok !== true || !r.conversation_id) continue
    const previous = latest.get(r.conversation_id)
    if (!previous || previous.created_at < r.created_at) latest.set(r.conversation_id, r)
  }
  const intents = tally([...latest.values()].map((r) => String(d(r).intent)), intentLabel)
  const analyzed = latest.size
  const uncertain = intents.find((i) => i.key === 'uncertain')?.count ?? 0

  const forced = of('intent.force')
  // WHY: rapporté aux conversations analysées sur la période, sinon la part pourrait dépasser 100 %.
  const correctedConversations = new Set(forced.map((r) => r.conversation_id).filter((id) => id && latest.has(id))).size
  const fields = tally(of('field.correct', 'field.clear').map((r) => String(d(r).key)), fieldLabel)

  const generated = of('suggestion.generate')
  const kept = generated.reduce((s, r) => s + num(d(r).kept), 0)
  const rejected = generated.reduce((s, r) => s + num(d(r).rejected), 0)
  const reasons = Object.entries(REJECTION_REASONS)
    .map(([key, label]) => ({ key, label, count: generated.reduce((s, r) => s + num(d(r)[`rejected_${key}`]), 0) }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
  const usage = (outcome: string) => of('suggestion.use').filter((r) => d(r).outcome === outcome).length
  const sentAsIs = usage('sent_as_is')
  const sentModified = usage('sent_modified')

  const placed = input.stages.filter(
    (s): s is StageRow & { copilot_pipeline: PipelineId; copilot_stage: string } =>
      (s.copilot_pipeline === 'individual' || s.copilot_pipeline === 'company') && !!s.copilot_stage,
  )
  const split = (key: string) => key.split(':') as [PipelineId, string]
  const current = tally(
    placed.map((s) => `${s.copilot_pipeline}:${s.copilot_stage}`),
    (key) => `${PIPELINES[split(key)[0]].label} · ${stageLabel(...split(key))}`,
  )
  const lostReasons = tally(
    placed.filter((s) => s.copilot_stage === LOST && s.copilot_lost_reason).map((s) => `${s.copilot_pipeline}:${s.copilot_lost_reason}`),
    (key) => PIPELINES[split(key)[0]].lostReasons[split(key)[1]] ?? split(key)[1],
  )

  const transfers = input.tasks.filter((t) => t.kind === 'transfer')
  const tasks = input.tasks.filter((t) => t.kind !== 'transfer')
  const stageChanges = of('stage.change')

  const metrics: CopilotMetrics = {
    analyses: { run: runs.length, failed: runs.filter((r) => d(r).ok !== true).length, conversations: analyzed },
    intents,
    uncertain: { count: uncertain, share: share(uncertain, analyzed) },
    corrections: {
      conversations: correctedConversations,
      share: share(correctedConversations, analyzed),
      intentsTo: tally(forced.map((r) => String(d(r).to)), intentLabel),
      fields,
      confirmed: of('field.confirm').length,
    },
    suggestions: {
      requests: generated.length,
      kept,
      rejected,
      rejectedShare: share(rejected, kept + rejected),
      reasons,
      chosen: usage('chosen'),
      sentAsIs,
      sentModified,
      modifiedShare: share(sentModified, sentAsIs + sentModified),
    },
    stages: {
      changes: stageChanges.length,
      followedSuggestion: stageChanges.filter((r) => d(r).followsSuggestion === true).length,
      current,
      lostReasons,
    },
    tasks: {
      created: tasks.length,
      done: tasks.filter((t) => t.status === 'done').length,
      open: tasks.filter((t) => t.status === 'open').length,
      cancelled: tasks.filter((t) => t.status === 'cancelled' && t.close_reason !== 'client_replied').length,
      clientReplied: tasks.filter((t) => t.close_reason === 'client_replied').length,
    },
    transfers: {
      requested: transfers.length,
      accepted: transfers.filter((t) => t.status === 'done').length,
      declined: transfers.filter((t) => t.status === 'cancelled' && t.closed_by !== null && t.closed_by === t.assignee_id).length,
      open: transfers.filter((t) => t.status === 'open').length,
    },
    hints: [],
  }
  metrics.hints = revisionHints(metrics)
  return metrics
}

/**
 * Pistes de révision, seulement au-dessus d'un volume minimal. Ce sont des
 * phrases à lire par la personne qui valide : aucune n'est appliquée.
 */
export function revisionHints(m: Omit<CopilotMetrics, 'hints'>): string[] {
  const hints: string[] = []
  const enough = m.analyses.conversations >= MIN_VOLUME
  if (enough && (m.uncertain.share ?? 0) >= 20) {
    hints.push(`${m.uncertain.share} % des conversations restent « incertaines » : une intention manque peut-être à la liste.`)
  }
  if (enough && (m.corrections.share ?? 0) >= 15 && m.corrections.intentsTo[0]) {
    hints.push(
      `L’équipe corrige l’intention dans ${m.corrections.share} % des conversations, surtout vers « ${m.corrections.intentsTo[0].label} » : sa définition est à préciser.`,
    )
  }
  const field = m.corrections.fields[0]
  if (field && field.count >= 10) hints.push(`« ${field.label} » est l’information la plus corrigée (${field.count} fois) : la consigne d’analyse est à revoir.`)
  const s = m.suggestions
  if (s.kept + s.rejected >= MIN_VOLUME && (s.rejectedShare ?? 0) >= 30 && s.reasons[0]) {
    hints.push(`${s.rejectedShare} % des suggestions sont écartées, d’abord pour « ${s.reasons[0].label} » : la consigne de rédaction est à revoir.`)
  }
  if (s.sentAsIs + s.sentModified >= 10 && (s.modifiedShare ?? 0) >= 50) {
    hints.push(`${s.modifiedShare} % des suggestions envoyées sont réécrites : le ton ou le contenu ne convient pas encore.`)
  }
  return hints
}
