'use client'

// Dossier et tâches du copilote, dans le panneau d'une conversation.
// L'étape est choisie par l'équipe (le serveur vérifie la donnée minimale) ;
// une relance est une tâche datée qui porte un brouillon : rien ne part seul.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Building2,
  CalendarClock,
  Check,
  CircleDashed,
  CornerDownLeft,
  FolderKanban,
  Link2Off,
  ListTodo,
  Loader2,
  Plus,
  Send,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { DossierResult } from '@/lib/copilot/dossier'
import type { OpportunityScore } from '@/lib/copilot/score'
import type { PipelineId } from '@/lib/copilot/pipeline'
import type { TaskView } from '@/lib/copilot/tasks'
import type { TaskKind } from '@/lib/copilot/task-rules'

const CARD = 'rounded-lg border bg-white p-3 dark:bg-slate-900'
const TITLE = 'flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300'

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Action impossible')
  return data as T
}

export function formatDue(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** ISO → valeur d'un champ datetime-local (heure du navigateur). */
function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// ── Dossier : étape, motif de perte, lien entreprise ─────────────────

export function DossierSection({ conversationId, refreshKey }: { conversationId: string; refreshKey: string }) {
  const requestKey = `${conversationId}|${refreshKey}`
  const [loaded, setLoaded] = useState<{ key: string; dossier: DossierResult | null; error: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [viewPipeline, setViewPipeline] = useState<PipelineId | null>(null)
  const [losing, setLosing] = useState(false)
  const [lostReason, setLostReason] = useState('')
  const [showEvidence, setShowEvidence] = useState(false)

  useEffect(() => {
    let alive = true
    call<{ dossier: DossierResult }>(`/api/inbox/conversations/${conversationId}/copilot/dossier`)
      .then((d) => alive && setLoaded({ key: requestKey, dossier: d.dossier, error: null }))
      .catch((e) => alive && setLoaded({ key: requestKey, dossier: null, error: e instanceof Error ? e.message : 'Dossier indisponible' }))
    return () => {
      alive = false
    }
  }, [conversationId, requestKey])

  const current = loaded?.key === requestKey ? loaded : null
  const dossier = current?.dossier ?? null

  async function put(body: Record<string, unknown>) {
    setBusy(true)
    setActionError(null)
    try {
      const data = await call<{ dossier: DossierResult }>(`/api/inbox/conversations/${conversationId}/copilot/dossier`, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      setLoaded({ key: requestKey, dossier: data.dossier, error: null })
      setLosing(false)
      setViewPipeline(null)
      return true
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action impossible')
      return false
    } finally {
      setBusy(false)
    }
  }

  if (!current || current.error || !dossier) {
    return (
      <section aria-label="Dossier" className={CARD}>
        <h3 className={TITLE}>
          <FolderKanban className="size-3.5" /> Dossier
        </h3>
        {current ? (
          <p className="mt-2 text-xs text-red-600">{current.error ?? 'Dossier indisponible'}</p>
        ) : (
          <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
            <Loader2 className="size-3 animate-spin" /> Chargement…
          </p>
        )}
      </section>
    )
  }
  if (!dossier.enabled) return null

  const pipeline = viewPipeline ?? dossier.pipeline
  const other: PipelineId = pipeline === 'individual' ? 'company' : 'individual'
  const isCurrent = (key: string) => pipeline === dossier.pipeline && dossier.stage === key
  const suggestedOption = dossier.options[dossier.pipeline].find((o) => o.key === dossier.suggested)

  return (
    <section aria-label="Dossier" className={CARD}>
      <h3 className={TITLE}>
        <FolderKanban className="size-3.5" /> Dossier · {pipeline === 'individual' ? 'Particulier' : 'Entreprise'}
        <button
          type="button"
          onClick={() => setViewPipeline(other)}
          className="ml-auto text-[10px] font-normal normal-case tracking-normal text-emerald-700 underline"
        >
          Parcours {other === 'individual' ? 'particulier' : 'entreprise'}
        </button>
      </h3>

      <p className="mt-1.5 text-sm">
        {dossier.stage ? (
          <>
            <strong>{dossier.stageLabel}</strong>
            {dossier.lostReasonLabel && <span className="text-slate-500"> · {dossier.lostReasonLabel}</span>}
            {dossier.stageAt && (
              <span className="text-xs text-slate-400"> · depuis le {new Date(dossier.stageAt).toLocaleDateString('fr-FR')}</span>
            )}
          </>
        ) : (
          <span className="text-slate-500">Aucune étape choisie</span>
        )}
      </p>

      <ScoreBlock score={dossier.score} />

      {dossier.suggestionDiffers && suggestedOption?.allowed && pipeline === dossier.pipeline && (
        <div className="mt-1.5 flex items-center gap-2 rounded bg-emerald-50 px-2 py-1 text-xs dark:bg-emerald-950">
          <span>
            D’après les faits : <strong>{dossier.suggestedLabel}</strong>
          </span>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto h-6 px-2 text-xs"
            disabled={busy}
            onClick={() => void put({ action: 'stage', pipeline: dossier.pipeline, stage: dossier.suggested })}
          >
            Appliquer
          </Button>
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Étapes">
        {dossier.options[pipeline].map((o) => (
          <button
            key={o.key}
            type="button"
            disabled={busy || !o.allowed || isCurrent(o.key)}
            title={o.allowed ? undefined : `Impossible : ${o.reason}`}
            aria-label={o.allowed ? o.label : `${o.label} — impossible : ${o.reason}`}
            onClick={() => void put({ action: 'stage', pipeline, stage: o.key })}
            className={cn(
              'rounded border px-1.5 py-0.5 text-[11px]',
              isCurrent(o.key)
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : o.allowed
                  ? 'hover:border-emerald-500 hover:text-emerald-700'
                  : 'cursor-not-allowed border-dashed text-slate-400',
            )}
          >
            {o.label}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => setLosing((v) => !v)}
          className={cn(
            'rounded border px-1.5 py-0.5 text-[11px]',
            pipeline === dossier.pipeline && dossier.stage === 'lost'
              ? 'border-red-600 bg-red-600 text-white'
              : 'text-red-700 hover:border-red-400',
          )}
        >
          Perdu…
        </button>
      </div>

      {losing && (
        <div className="mt-2 flex items-center gap-1.5">
          <select
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value)}
            className="h-7 flex-1 rounded border bg-transparent px-1 text-xs"
            aria-label="Motif de perte"
          >
            <option value="">Motif de perte…</option>
            {dossier.lostReasons[pipeline].map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="destructive"
            className="h-7 px-2 text-xs"
            disabled={busy || !lostReason}
            onClick={() => void put({ action: 'stage', pipeline, stage: 'lost', lostReason })}
          >
            Déclarer perdu
          </Button>
        </div>
      )}

      {actionError && <p className="mt-1.5 text-xs text-red-600">Refusé : {actionError}</p>}

      <button type="button" onClick={() => setShowEvidence((v) => !v)} className="mt-2 text-[11px] text-slate-500 underline">
        {showEvidence ? 'Masquer les preuves' : 'Voir les preuves'}
      </button>
      {showEvidence && (
        <ul className="mt-1 space-y-0.5 text-xs">
          {dossier.evidence.map((e) => (
            <li key={e.key} className="flex items-center gap-1.5">
              {e.ok ? <Check className="size-3 text-emerald-600" /> : <CircleDashed className="size-3 text-slate-400" />}
              <span className={e.ok ? '' : 'text-slate-500'}>{e.label}</span>
            </li>
          ))}
        </ul>
      )}

      {pipeline === 'company' && (
        <CompanyLink company={dossier.company} busy={busy} onLink={(companyId) => put({ action: 'company', companyId })} />
      )}
    </section>
  )
}

const LEVEL_STYLE = {
  high: 'bg-emerald-100 text-emerald-800',
  medium: 'bg-amber-100 text-amber-800',
  low: 'bg-slate-100 text-slate-600',
} as const

/** Score d'opportunité et ses règles : il informe, il ne déclenche rien. */
function ScoreBlock({ score }: { score: OpportunityScore }) {
  const [open, setOpen] = useState(false)
  if (!score.applicable) return <p className="mt-1 text-[11px] text-slate-500">Sans score : {score.reason}</p>
  return (
    <div className="mt-1.5 text-xs">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1.5">
        <span className={cn('rounded px-1.5 py-0.5 font-semibold', LEVEL_STYLE[score.level])}>{score.score}/100</span>
        <span>Opportunité {score.levelLabel.toLowerCase()}</span>
        <span className="text-[11px] text-slate-500 underline">{open ? 'masquer' : 'pourquoi ?'}</span>
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5">
          {score.rules.map((r) => (
            <li key={r.key} className="flex items-center gap-1.5">
              {r.met ? (
                <Check aria-label="Remplie" className="size-3 text-emerald-600" />
              ) : (
                <CircleDashed aria-label="Non remplie" className="size-3 text-slate-400" />
              )}
              <span className={r.met ? '' : 'text-slate-500'}>{r.label}</span>
              <span className="ml-auto tabular-nums text-slate-500">
                {r.met ? r.weight : 0} / {r.weight}
              </span>
            </li>
          ))}
          <li className="text-[10px] text-slate-400">Ramené sur 100 selon les règles utiles à cette intention. Il ne déclenche aucune action.</li>
        </ul>
      )}
    </div>
  )
}

function CompanyLink({
  company,
  busy,
  onLink,
}: {
  company: { id: string; name: string | null } | null
  busy: boolean
  onLink: (companyId: string | null) => Promise<boolean>
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ id: string; name: string }[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function search() {
    setError(null)
    try {
      const data = await call<{ items: { id: string; name: string }[] }>(`/api/inbox/copilot/companies?q=${encodeURIComponent(query)}`)
      setResults(data.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recherche impossible')
    }
  }

  if (company) {
    return (
      <div className="mt-2 flex items-center gap-1.5 border-t pt-2 text-xs">
        <Building2 className="size-3.5 text-slate-500" />
        <Link href={`/admin/entreprise/${company.id}`} className="font-medium text-emerald-700 underline">
          {company.name ?? 'Dossier entreprise'}
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onLink(null)}
          className="ml-auto flex items-center gap-1 text-slate-500 hover:text-red-600"
          title="Délier ce dossier"
        >
          <Link2Off className="size-3" /> Délier
        </button>
      </div>
    )
  }
  return (
    <div className="mt-2 border-t pt-2">
      <p className="text-xs text-slate-500">Relier un dossier entreprise existant :</p>
      <form
        className="mt-1 flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nom de l’entreprise"
          aria-label="Rechercher un dossier entreprise"
          className="h-7 flex-1 rounded border bg-transparent px-2 text-xs"
        />
        <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs">
          Chercher
        </Button>
      </form>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {results && results.length === 0 && <p className="mt-1 text-xs text-slate-500">Aucun dossier trouvé.</p>}
      {results && results.length > 0 && (
        <ul className="mt-1 max-h-32 overflow-y-auto text-xs">
          {results.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5 py-0.5">
              <span className="flex-1 truncate">{c.name}</span>
              <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={busy} onClick={() => void onLink(c.id)}>
                Relier
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Tâches et relances ─────────────────

interface TasksPayload {
  open: TaskView[]
  closed: TaskView[]
  defaults: { kinds: { key: TaskKind; label: string; dueAt: string }[]; followUpDraft: string }
  me: { id: string; name: string }
}

/** Fermeture d'une tâche ; « accepted » et « declined » sont la réponse à un transfert. */
export type TaskOutcome = 'done' | 'cancelled' | 'accepted' | 'declined'

export function TaskRow({
  t,
  meId,
  onClose,
  onInsert,
  busy,
  extra,
}: {
  t: TaskView
  meId?: string
  onClose?: (status: TaskOutcome) => void
  onInsert?: (text: string) => void
  busy?: boolean
  extra?: React.ReactNode
}) {
  const [confirmCancel, setConfirmCancel] = useState(false)
  const late = t.bucket === 'overdue' && t.status === 'open'
  return (
    <li className="py-1.5 text-xs">
      <div className="flex items-center gap-1.5">
        <CalendarClock className={cn('size-3.5', late ? 'text-red-600' : 'text-slate-500')} />
        <strong>{t.kindLabel}</strong>
        <span className={late ? 'text-red-600' : 'text-slate-500'}>{formatDue(t.dueAt)}</span>
        {t.status !== 'open' && <span className="ml-auto text-slate-400">{t.closeReasonLabel ?? t.statusLabel}</span>}
        {t.status === 'open' && t.assigneeName && <span className="ml-auto truncate text-slate-500">→ {t.assigneeName}</span>}
      </div>
      {extra}
      {t.label && <p className="mt-0.5">{t.label}</p>}
      {t.draft && t.status === 'open' && (
        <p className="mt-0.5 line-clamp-3 rounded bg-slate-50 p-1.5 italic text-slate-600 dark:bg-slate-800">{t.draft}</p>
      )}
      {t.status === 'open' && onClose && t.kind === 'transfer' && t.assigneeId === meId && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <Button size="sm" className="h-6 px-2 text-xs" disabled={busy} onClick={() => onClose('accepted')}>
            <Check className="mr-1 size-3" /> Accepter
          </Button>
          <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={busy} onClick={() => onClose('declined')}>
            <X className="mr-1 size-3" /> Refuser
          </Button>
          {t.createdByName && <span className="text-slate-500">proposé par {t.createdByName}</span>}
        </div>
      )}
      {t.status === 'open' && onClose && !(t.kind === 'transfer' && t.assigneeId === meId) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {t.draft && onInsert && (
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => onInsert(t.draft as string)}>
              <CornerDownLeft className="mr-1 size-3" /> Mettre dans la réponse
            </Button>
          )}
          {t.kind === 'transfer' ? (
            <span className="self-center text-slate-500">en attente de sa réponse</span>
          ) : (
            <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={busy} onClick={() => onClose('done')}>
              <Check className="mr-1 size-3" /> Fait
            </Button>
          )}
          {confirmCancel ? (
            <Button size="sm" variant="destructive" className="h-6 px-2 text-xs" disabled={busy} onClick={() => onClose('cancelled')}>
              Confirmer l’annulation
            </Button>
          ) : (
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={busy} onClick={() => setConfirmCancel(true)}>
              <X className="mr-1 size-3" /> Annuler
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

export function TasksSection({
  conversationId,
  suggestedKind,
  onInsert,
}: {
  conversationId: string
  suggestedKind: TaskKind
  onInsert?: (text: string) => void
}) {
  const [version, setVersion] = useState(0)
  const requestKey = `${conversationId}|${version}`
  const [loaded, setLoaded] = useState<{ key: string; data: TasksPayload | null; error: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [transferring, setTransferring] = useState(false)
  const [showClosed, setShowClosed] = useState(false)

  useEffect(() => {
    let alive = true
    call<TasksPayload>(`/api/inbox/conversations/${conversationId}/copilot/tasks`)
      .then((d) => alive && setLoaded({ key: requestKey, data: d, error: null }))
      .catch((e) => alive && setLoaded({ key: requestKey, data: null, error: e instanceof Error ? e.message : 'Tâches indisponibles' }))
    return () => {
      alive = false
    }
  }, [conversationId, requestKey])

  const current = loaded?.key === requestKey ? loaded : null
  // WHY: pendant un rechargement, on garde la liste précédente de la même conversation (pas de clignotement).
  const data = current?.data ?? (loaded?.key.startsWith(`${conversationId}|`) ? loaded.data : null)

  async function closeTask(id: string, status: TaskOutcome) {
    setBusy(true)
    setActionError(null)
    try {
      await call(`/api/inbox/copilot/tasks/${id}`, { method: 'PUT', body: JSON.stringify({ status }) })
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusy(false)
      setVersion((v) => v + 1)
    }
  }

  return (
    <section aria-label="Tâches" className={CARD}>
      <h3 className={TITLE}>
        <ListTodo className="size-3.5" /> Tâches et relances
        {data && !creating && !transferring && (
          <span className="ml-auto flex gap-2 text-[10px] font-normal normal-case tracking-normal text-emerald-700">
            {!data.open.some((t) => t.kind === 'transfer') && (
              <button type="button" onClick={() => setTransferring(true)} className="flex items-center gap-0.5 underline">
                <Send className="size-3" /> Transférer
              </button>
            )}
            <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-0.5 underline">
              <Plus className="size-3" /> Nouvelle
            </button>
          </span>
        )}
      </h3>

      {!data && !current?.error && (
        <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
          <Loader2 className="size-3 animate-spin" /> Chargement…
        </p>
      )}
      {current?.error && <p className="mt-2 text-xs text-red-600">{current.error}</p>}

      {data && creating && (
        <TaskForm
          conversationId={conversationId}
          defaults={data.defaults}
          me={data.me}
          initialKind={suggestedKind}
          onDone={(created) => {
            setCreating(false)
            if (created) setVersion((v) => v + 1)
          }}
        />
      )}

      {data && transferring && (
        <TransferForm
          conversationId={conversationId}
          meId={data.me.id}
          onDone={(sent) => {
            setTransferring(false)
            if (sent) setVersion((v) => v + 1)
          }}
        />
      )}

      {data && data.open.length === 0 && !creating && !transferring && <p className="mt-2 text-xs text-slate-500">Aucune tâche en cours.</p>}
      {data && data.open.length > 0 && (
        <ul className="mt-1 divide-y">
          {data.open.map((t) => (
            <TaskRow key={t.id} t={t} meId={data.me.id} busy={busy} onInsert={onInsert} onClose={(s) => void closeTask(t.id, s)} />
          ))}
        </ul>
      )}
      {actionError && <p className="mt-1 text-xs text-red-600">{actionError}</p>}

      {data && data.closed.length > 0 && (
        <>
          <button type="button" onClick={() => setShowClosed((v) => !v)} className="mt-1 text-[11px] text-slate-500 underline">
            {showClosed ? 'Masquer les tâches fermées' : `Tâches fermées (${data.closed.length})`}
          </button>
          {showClosed && (
            <ul className="mt-1 divide-y opacity-70">
              {data.closed.map((t) => (
                <TaskRow key={t.id} t={t} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

/** Collègues actifs de la messagerie, sans soi. */
function useTeam(meId: string) {
  const [team, setTeam] = useState<{ id: string; name: string }[] | null>(null)
  useEffect(() => {
    let alive = true
    call<{ items: { id: string; name: string; active: boolean }[] }>('/api/inbox/collaborators')
      .then((d) => alive && setTeam(d.items.filter((c) => c.active && c.id !== meId)))
      .catch(() => alive && setTeam([]))
    return () => {
      alive = false
    }
  }, [meId])
  return team
}

function TransferForm({ conversationId, meId, onDone }: { conversationId: string; meId: string; onDone: (sent: boolean) => void }) {
  const team = useTeam(meId)
  const [toId, setToId] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await call(`/api/inbox/conversations/${conversationId}/copilot/transfer`, {
        method: 'POST',
        body: JSON.stringify({ toId, reason: reason || null }),
      })
      onDone(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Transfert impossible')
      setBusy(false)
    }
  }

  return (
    <form
      className="mt-2 space-y-1.5 rounded border border-dashed p-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <select
        value={toId}
        onChange={(e) => setToId(e.target.value)}
        className="h-7 w-full rounded border bg-transparent px-1.5 text-xs"
        aria-label="Transférer à"
      >
        <option value="">{team?.length === 0 ? 'Aucun autre collègue actif' : 'Transférer à…'}</option>
        {(team ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={140}
        placeholder="Motif (facultatif)"
        aria-label="Motif du transfert"
        className="h-7 w-full rounded border bg-transparent px-1.5 text-xs"
      />
      <p className="text-[10px] text-slate-400">La conversation ne change de responsable que si votre collègue accepte. Le client n’en est pas informé.</p>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onDone(false)}>
          Fermer
        </Button>
        <Button type="submit" size="sm" className="h-7 px-2 text-xs" disabled={busy || !toId}>
          Proposer le transfert
        </Button>
      </div>
    </form>
  )
}

function TaskForm({
  conversationId,
  defaults,
  me,
  initialKind,
  onDone,
}: {
  conversationId: string
  defaults: TasksPayload['defaults']
  me: { id: string; name: string }
  initialKind: TaskKind
  onDone: (created: boolean) => void
}) {
  const dueFor = (k: TaskKind) => toLocalInput(defaults.kinds.find((x) => x.key === k)?.dueAt ?? new Date().toISOString())
  const [kind, setKind] = useState<TaskKind>(initialKind)
  const [due, setDue] = useState(() => dueFor(initialKind))
  const [label, setLabel] = useState('')
  const [draft, setDraft] = useState(defaults.followUpDraft)
  const [assigneeId, setAssigneeId] = useState(me.id)
  const team = useTeam(me.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await call(`/api/inbox/conversations/${conversationId}/copilot/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          kind,
          dueAt: new Date(due).toISOString(),
          label: label || null,
          draft: kind === 'follow_up' ? draft : null,
          assigneeId,
        }),
      })
      onDone(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tâche non enregistrée')
    } finally {
      setBusy(false)
    }
  }

  const field = 'h-7 w-full rounded border bg-transparent px-1.5 text-xs'
  return (
    <form
      className="mt-2 space-y-1.5 rounded border border-dashed p-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="grid grid-cols-2 gap-1.5">
        <select
          value={kind}
          onChange={(e) => {
            const k = e.target.value as TaskKind
            setKind(k)
            setDue(dueFor(k))
          }}
          className={field}
          aria-label="Type de tâche"
        >
          {defaults.kinds.map((k) => (
            <option key={k.key} value={k.key}>
              {k.label}
            </option>
          ))}
        </select>
        <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={field} aria-label="Échéance" required />
      </div>
      <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={field} aria-label="Pour">
        <option value={me.id}>Pour moi ({me.name})</option>
        {(team ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            Pour {c.name}
          </option>
        ))}
      </select>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        maxLength={140}
        placeholder="Intitulé (facultatif)"
        className={field}
        aria-label="Intitulé"
      />
      {kind === 'follow_up' && (
        <>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={2000}
            rows={3}
            className="w-full rounded border bg-transparent p-1.5 text-xs"
            aria-label="Brouillon de la relance"
          />
          <p className="text-[10px] text-slate-400">
            Brouillon : rien ne part seul. Vous le mettrez dans la réponse le jour venu ; la relance est annulée si le client écrit
            d’ici là.
          </p>
        </>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onDone(false)}>
          Fermer
        </Button>
        <Button type="submit" size="sm" className="h-7 px-2 text-xs" disabled={busy || !due}>
          {busy ? <Loader2 className="size-3 animate-spin" /> : 'Créer la tâche'}
        </Button>
      </div>
    </form>
  )
}
