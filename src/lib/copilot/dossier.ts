// ============================================
// Copilote — dossier d'une conversation (serveur uniquement)
// ============================================
// Étape du parcours (choisie par un humain, vérifiée par le code), motif de
// perte, lien simple vers un dossier entreprise. Les preuves viennent du
// panneau (intention et informations retenues), des paniers et sélections
// réellement partis, et des inscriptions du numéro.

import { createAdminClient } from '@/lib/supabase/admin'
import { dossierStage, stageEvidence, type DossierStage } from './dossier-rules'
import { getCopilotPanel, type FieldView } from './panel-state'
import { checkTransition, LOST, type PipelineId, type StageEvidence } from './pipeline'
import { opportunityScore, type OpportunityScore } from './score'
import { logCopilotEvent } from './service'
import type { Actor } from './tasks'

type Db = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>

export interface DossierDto extends DossierStage {
  enabled: true
  company: { id: string; name: string | null } | null
  /** Score expliqué : il informe, il ne déclenche rien. */
  score: OpportunityScore
}

export type DossierResult = DossierDto | { enabled: false }

export class DossierError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const KNOWN_STATES = new Set(['detected', 'corrected', 'confirmed'])

function knownFrom(fields: FieldView[]) {
  const known = new Set(fields.filter((f) => f.value !== null && KNOWN_STATES.has(f.state)).map((f) => `${f.kind}:${f.key}`))
  return (kind: 'criterion' | 'fact', key: string) => known.has(`${kind}:${key}`)
}

/** Une table absente ou illisible ne prouve rien : la preuve reste fausse. */
async function exists(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<boolean> {
  const { data, error } = await query
  return !error && Array.isArray(data) && data.length > 0
}

async function load(conversationId: string, db: Db, now: Date = new Date()): Promise<{ dto: DossierDto; evidence: StageEvidence } | null> {
  const panel = await getCopilotPanel(conversationId, { db })
  if (!panel.enabled) return null

  const { data: convData, error: convError } = await db
    .from('wa_conversations')
    .select('id, phone, last_inbound_at, copilot_pipeline, copilot_stage, copilot_stage_at, copilot_lost_reason, copilot_company_id')
    .eq('id', conversationId)
    .maybeSingle()
  // WHY: colonne absente (migration de la phase 6 pas encore appliquée) ≠ conversation inconnue.
  if (convError) throw new DossierError(500, 'Dossier indisponible')
  const conv = convData as Row | null
  if (!conv) throw new DossierError(404, 'Conversation introuvable')

  const companyId = typeof conv.copilot_company_id === 'string' ? conv.copilot_company_id : null
  const phone = typeof conv.phone === 'string' && conv.phone ? `+${conv.phone}` : null

  const [cartSent, selectionSent, inscriptions, company] = await Promise.all([
    exists(db.from('wa_carts').select('id').eq('conversation_id', conversationId).in('status', ['sent', 'partial']).limit(1)),
    exists(
      db
        .from('wa_send_requests')
        .select('id')
        .eq('conversation_id', conversationId)
        .eq('kind', 'selection')
        .eq('status', 'sent')
        .limit(1),
    ),
    phone ? db.from('fia_inscriptions').select('statut').eq('telephone_whatsapp', phone) : Promise.resolve({ data: [], error: null }),
    companyId ? db.from('company_profiles').select('id, nom_entreprise').eq('id', companyId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])

  const known = knownFrom([...panel.criteria, ...panel.facts])
  const evidence = stageEvidence({
    intent: panel.intent,
    known,
    offerSent: cartSent || selectionSent,
    inscriptionStatuses: inscriptions.error ? [] : ((inscriptions.data ?? []) as Row[]).map((i) => String(i.statut)),
    companyLinked: companyId !== null,
  })
  const stage = dossierStage({
    stored: {
      pipeline: conv.copilot_pipeline,
      stage: conv.copilot_stage,
      stageAt: conv.copilot_stage_at,
      lostReason: conv.copilot_lost_reason,
    },
    intent: panel.intent,
    evidence,
  })
  const companyRow = company.data as Row | null
  return {
    dto: {
      enabled: true,
      ...stage,
      company: companyId ? { id: companyId, name: companyRow ? String(companyRow.nom_entreprise ?? '') || null : null } : null,
      score: opportunityScore({
        intent: panel.intent,
        known,
        offerSent: evidence.offerSent,
        enrollmentPending: evidence.enrollmentPending,
        enrollmentPaid: evidence.enrollmentPaid,
        lastInboundAt: typeof conv.last_inbound_at === 'string' ? conv.last_inbound_at : null,
        stage: stage.stage,
        now,
      }),
    },
    evidence,
  }
}

/** Dossier de la conversation, ou { enabled: false } si le copilote est coupé. */
export async function getDossier(conversationId: string, deps: { db?: Db } = {}): Promise<DossierResult> {
  const loaded = await load(conversationId, deps.db ?? createAdminClient())
  return loaded ? loaded.dto : { enabled: false }
}

/**
 * Change l'étape (ou déclare perdu, ou rouvre) après vérification de la
 * donnée minimale. Le journal garde l'ancienne et la nouvelle étape.
 *
 * @throws DossierError 400 avec la raison quand la condition manque.
 */
export async function setStage(
  conversationId: string,
  input: { pipeline: unknown; stage: unknown; lostReason?: unknown },
  actor: Actor,
  deps: { db?: Db; now?: Date } = {},
): Promise<DossierDto> {
  const db = deps.db ?? createAdminClient()
  const now = deps.now ?? new Date()
  const loaded = await load(conversationId, db)
  if (!loaded) throw new DossierError(409, 'Le copilote est désactivé')
  if (input.pipeline !== 'individual' && input.pipeline !== 'company') throw new DossierError(400, 'parcours inconnu')
  if (typeof input.stage !== 'string') throw new DossierError(400, 'étape manquante')
  const pipeline: PipelineId = input.pipeline
  const lostReason = typeof input.lostReason === 'string' ? input.lostReason : null

  const check = checkTransition({ pipeline, to: input.stage, evidence: loaded.evidence, lostReason })
  if (!check.ok) throw new DossierError(400, check.reason)

  const { error } = await db
    .from('wa_conversations')
    .update({
      copilot_pipeline: pipeline,
      copilot_stage: input.stage,
      copilot_stage_at: now.toISOString(),
      copilot_lost_reason: input.stage === LOST ? lostReason : null,
    })
    .eq('id', conversationId)
  if (error) throw new DossierError(500, 'Étape non enregistrée')

  await logCopilotEvent(
    {
      actor,
      action: 'stage.change',
      conversationId,
      details: {
        pipeline,
        from: loaded.dto.stage,
        to: input.stage,
        lostReason: input.stage === LOST ? lostReason : null,
        followsSuggestion: input.stage === loaded.dto.suggested,
      },
    },
    db,
  )
  return (await load(conversationId, db))?.dto as DossierDto
}

/** Relie (ou délie, companyId = null) la conversation à un dossier entreprise existant. */
export async function linkCompany(
  conversationId: string,
  companyId: string | null,
  actor: Actor,
  deps: { db?: Db } = {},
): Promise<DossierDto> {
  const db = deps.db ?? createAdminClient()
  if (companyId) {
    const { data } = await db.from('company_profiles').select('id').eq('id', companyId).maybeSingle()
    if (!data) throw new DossierError(404, 'Dossier entreprise introuvable')
  }
  const { data: updated, error } = await db
    .from('wa_conversations')
    .update({ copilot_company_id: companyId })
    .eq('id', conversationId)
    .select('id')
  if (error) throw new DossierError(500, 'Lien non enregistré')
  if (!((updated ?? []) as Row[]).length) throw new DossierError(404, 'Conversation introuvable')
  await logCopilotEvent({ actor, action: 'company.link', conversationId, details: { linked: companyId !== null } }, db)
  const loaded = await load(conversationId, db)
  if (!loaded) throw new DossierError(409, 'Le copilote est désactivé')
  return loaded.dto
}

/** Dossiers entreprise dont le nom contient la recherche (20 au plus). */
export async function searchCompanies(query: string, deps: { db?: Db } = {}): Promise<{ id: string; name: string }[]> {
  const db = deps.db ?? createAdminClient()
  // WHY: % _ , ( ) ont un sens dans un filtre PostgREST ; on les retire de la saisie.
  const q = query.replace(/[%_,()\\]/g, ' ').trim().slice(0, 60)
  const base = db.from('company_profiles').select('id, nom_entreprise')
  const { data, error } = await (q ? base.ilike('nom_entreprise', `%${q}%`) : base).order('nom_entreprise').limit(20)
  if (error) throw new DossierError(500, 'Dossiers entreprise indisponibles')
  return ((data ?? []) as Row[]).map((c) => ({ id: String(c.id), name: String(c.nom_entreprise ?? '') }))
}
