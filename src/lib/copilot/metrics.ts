// ============================================
// Copilote — lecture des mesures (serveur uniquement, administrateurs)
// ============================================

import { createAdminClient } from '@/lib/supabase/admin'
import { aggregateMetrics, METRICS_DAYS, type AuditRow, type CopilotMetrics, type StageRow, type TaskRowLite } from './metrics-rules'

type Db = ReturnType<typeof createAdminClient>

/** PostgREST rend 1 000 lignes au plus par requête : sans pages, les totaux seraient faux. */
const PAGE = 1000
const MAX_PAGES = 20

export interface MetricsResult {
  since: string
  days: number
  /** Vrai si le volume dépasse ce qui est lu : les chiffres sont alors partiels. */
  truncated: boolean
  metrics: CopilotMetrics
}

async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string } | null }>,
): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = []
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(i * PAGE, (i + 1) * PAGE - 1)
    if (error) throw new Error(`mesures illisibles (${error.code ?? 'erreur'})`)
    const batch = (data ?? []) as T[]
    rows.push(...batch)
    if (batch.length < PAGE) return { rows, truncated: false }
  }
  return { rows, truncated: true }
}

/** Mesures des trente derniers jours. Compte des événements, ne lit aucun message. */
export async function getCopilotMetrics(deps: { db?: Db; now?: Date } = {}): Promise<MetricsResult> {
  const db = deps.db ?? createAdminClient()
  const since = new Date((deps.now ?? new Date()).getTime() - METRICS_DAYS * 24 * 3600_000).toISOString()
  const [audit, tasks, stages] = await Promise.all([
    readAll<AuditRow>((a, b) =>
      db.from('wa_copilot_audit').select('action, conversation_id, details, created_at').gte('created_at', since).order('id').range(a, b),
    ),
    readAll<TaskRowLite>((a, b) =>
      db.from('wa_copilot_tasks').select('kind, status, close_reason, closed_by, assignee_id').gte('created_at', since).order('id').range(a, b),
    ),
    readAll<StageRow>((a, b) =>
      db
        .from('wa_conversations')
        .select('copilot_pipeline, copilot_stage, copilot_lost_reason')
        .gte('copilot_stage_at', since)
        .order('id')
        .range(a, b),
    ),
  ])
  return {
    since,
    days: METRICS_DAYS,
    truncated: audit.truncated || tasks.truncated || stages.truncated,
    metrics: aggregateMetrics({ audit: audit.rows, tasks: tasks.rows, stages: stages.rows }),
  }
}
