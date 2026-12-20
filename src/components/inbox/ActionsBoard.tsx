'use client'

// « Mes actions du jour » : tâches en retard ou dues aujourd'hui, les miennes
// ou celles de l'équipe. Une relance s'ouvre dans sa conversation, où son
// brouillon se met dans la réponse d'un clic ; rien ne part seul.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ListTodo, Loader2, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ActionItem } from '@/lib/copilot/tasks'
import { DUE_BUCKETS } from '@/lib/copilot/task-rules'
import { TaskRow, type TaskOutcome } from './CopilotDossier'

const POLL_MS = 60_000
type Scope = 'mine' | 'all'

interface Payload {
  items: ActionItem[]
  counts: { overdue: number; today: number; transfers: number }
  meId: string
}

const GROUPS = [
  { key: 'transfer', title: 'Transferts en attente' },
  { key: 'overdue', title: DUE_BUCKETS.overdue },
  { key: 'today', title: DUE_BUCKETS.today },
] as const

export function ActionsBoard() {
  const [scope, setScope] = useState<Scope>('mine')
  const [version, setVersion] = useState(0)
  const requestKey = `${scope}|${version}`
  const [loaded, setLoaded] = useState<{ key: string; data: Payload | null; error: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch(`/api/inbox/copilot/tasks?scope=${scope}`, { cache: 'no-store' })
        .then(async (res) => {
          const data = await res.json()
          if (!res.ok) throw new Error(data.error ?? 'Lecture impossible')
          if (alive) setLoaded({ key: requestKey, data, error: null })
        })
        .catch((e) => alive && setLoaded({ key: requestKey, data: null, error: e instanceof Error ? e.message : 'Lecture impossible' }))
    void load()
    const timer = setInterval(() => {
      if (!document.hidden) void load()
    }, POLL_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [scope, requestKey])

  const current = loaded?.key === requestKey ? loaded : null
  const data = current?.data ?? (loaded?.key.startsWith(`${scope}|`) ? loaded.data : null)

  async function close(id: string, status: TaskOutcome) {
    setBusy(true)
    setActionError(null)
    try {
      const res = await fetch(`/api/inbox/copilot/tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Action impossible')
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusy(false)
      setVersion((v) => v + 1)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b bg-white px-4 py-2 dark:bg-slate-900">
        <Link href="/messagerie" className="text-slate-500 hover:text-slate-900" aria-label="Retour à la messagerie">
          <ArrowLeft className="size-5" />
        </Link>
        <ListTodo className="size-5 text-emerald-600" />
        <h1 className="font-semibold">Mes actions du jour</h1>
        {data && (
          <span className="text-xs text-slate-500">
            En retard <strong className="text-red-600">{data.counts.overdue}</strong> · Aujourd’hui <strong>{data.counts.today}</strong> ·
            Transferts <strong>{data.counts.transfers}</strong>
          </span>
        )}
        <div className="ml-auto flex gap-1 text-xs" role="tablist" aria-label="Portée">
          {(['mine', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              onClick={() => setScope(s)}
              className={cn('rounded px-2 py-1', scope === s ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800')}
            >
              {s === 'mine' ? 'Les miennes' : 'Toute l’équipe'}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-3xl space-y-4">
          {!data && !current?.error && (
            <p className="flex items-center gap-1 text-sm text-slate-500">
              <Loader2 className="size-4 animate-spin" /> Chargement…
            </p>
          )}
          {current?.error && <p className="text-sm text-red-600">{current.error}</p>}
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
          {data && data.items.length === 0 && (
            <p className="rounded-lg border bg-white p-6 text-center text-sm text-slate-500 dark:bg-slate-900">
              Rien d’échu ni de prévu aujourd’hui{scope === 'mine' ? ' pour vous' : ''}.
            </p>
          )}
          {data &&
            GROUPS.map(({ key: group, title }) => {
              const items = data.items.filter((i) => (i.kind === 'transfer' ? 'transfer' : i.bucket) === group)
              if (items.length === 0) return null
              return (
                <section key={group} aria-label={title} className="rounded-lg border bg-white p-3 dark:bg-slate-900">
                  <h2
                    className={cn(
                      'text-xs font-semibold uppercase tracking-wide',
                      group === 'overdue' ? 'text-red-600' : 'text-slate-600',
                    )}
                  >
                    {title} ({items.length})
                  </h2>
                  <ul className="mt-1 divide-y">
                    {items.map((t) => (
                      <TaskRow
                        key={t.id}
                        t={t}
                        meId={data.meId}
                        busy={busy}
                        onClose={(s) => void close(t.id, s)}
                        extra={
                          <Link
                            href={`/messagerie?c=${t.conversationId}`}
                            className="mt-0.5 inline-flex items-center gap-1 font-medium text-emerald-700 underline"
                          >
                            <MessageCircle className="size-3" /> {t.conversationName}
                            {t.kind === 'follow_up' && <span className="font-normal text-slate-500"> — ouvrir pour relancer</span>}
                          </Link>
                        }
                      />
                    ))}
                  </ul>
                </section>
              )
            })}
          <p className="text-center text-[11px] text-slate-400">
            Une relance n’est jamais envoyée seule : ouvrez la conversation, mettez le brouillon dans la réponse, relisez, envoyez.
          </p>
        </div>
      </div>
    </div>
  )
}
