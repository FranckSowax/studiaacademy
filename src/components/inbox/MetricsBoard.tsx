'use client'

// Mesures du copilote sur trente jours (administrateurs). Les pistes sont à
// lire par un humain : rien ne modifie les intentions, les règles ni les consignes.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, BarChart3, Lightbulb, Loader2 } from 'lucide-react'
import type { MetricsResult } from '@/lib/copilot/metrics'
import { MIN_VOLUME, type Count } from '@/lib/copilot/metrics-rules'

const pct = (v: number | null) => (v === null ? '—' : `${v} %`)

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border bg-white p-4 dark:bg-slate-900">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  )
}

function Figures({ items }: { items: [label: string, value: string | number][] }) {
  return (
    <dl className="space-y-1 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
          <dd className="font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Bars({ title, items }: { title: string; items: Count[] }) {
  if (items.length === 0) return null
  const max = Math.max(...items.map((i) => i.count))
  return (
    <div>
      <h3 className="text-xs text-slate-500">{title}</h3>
      <ul className="mt-1 space-y-1.5">
        {items.slice(0, 8).map((i) => (
          <li key={i.key} className="text-xs">
            <div className="flex justify-between gap-3">
              <span>{i.label}</span>
              <span className="tabular-nums">{i.count}</span>
            </div>
            <div aria-hidden className="mt-0.5 h-1.5 rounded bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded bg-emerald-600" style={{ width: `${(i.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function MetricsBoard() {
  const [data, setData] = useState<MetricsResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    fetch('/api/inbox/copilot/metrics', { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json()
        if (!res.ok) throw new Error(body.error ?? 'Mesures indisponibles')
        if (alive) setData(body)
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Mesures indisponibles'))
    return () => {
      alive = false
    }
  }, [])

  const m = data?.metrics
  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b bg-white px-4 py-2 dark:bg-slate-900">
        <Link href="/messagerie" className="text-slate-500 hover:text-slate-900" aria-label="Retour à la messagerie">
          <ArrowLeft className="size-5" />
        </Link>
        <BarChart3 className="size-5 text-emerald-600" />
        <h1 className="font-semibold">Mesures du copilote</h1>
        {data && <span className="text-xs text-slate-500">depuis le {new Date(data.since).toLocaleDateString('fr-FR')}</span>}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-5xl space-y-4">
          {!data && !error && (
            <p className="flex items-center gap-1 text-sm text-slate-500">
              <Loader2 className="size-4 animate-spin" /> Chargement…
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          {data?.truncated && <p className="text-sm text-amber-700">Volume très élevé : ces chiffres sont partiels.</p>}
          {m && (
            <>
              <section aria-label="Pistes de révision" className="rounded-lg border bg-white p-4 text-sm dark:bg-slate-900">
                <h2 className="flex items-center gap-1.5 font-semibold">
                  <Lightbulb className="size-4 text-amber-600" /> Pistes de révision
                </h2>
                {m.hints.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {m.hints.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-slate-500">
                    {m.analyses.conversations < MIN_VOLUME
                      ? `Pas encore assez de volume pour conclure (${m.analyses.conversations} conversation(s) analysée(s), ${MIN_VOLUME} au moins).`
                      : 'Rien à signaler.'}
                  </p>
                )}
              </section>

              <div className="grid gap-4 md:grid-cols-2">
                <Card title="Analyses">
                  <Figures
                    items={[
                      ['Conversations analysées', m.analyses.conversations],
                      ['Analyses lancées', m.analyses.run],
                      ['Analyses inexploitables', m.analyses.failed],
                      ['Intention « incertaine »', `${m.uncertain.count} (${pct(m.uncertain.share)})`],
                    ]}
                  />
                  <Bars title="Intentions (dernière analyse de chaque conversation)" items={m.intents} />
                </Card>
                <Card title="Corrections de l’équipe">
                  <Figures
                    items={[
                      ['Conversations à l’intention corrigée', `${m.corrections.conversations} (${pct(m.corrections.share)})`],
                      ['Informations confirmées', m.corrections.confirmed],
                    ]}
                  />
                  <Bars title="Intentions corrigées vers" items={m.corrections.intentsTo} />
                  <Bars title="Informations corrigées ou effacées" items={m.corrections.fields} />
                </Card>
                <Card title="Réponses suggérées">
                  <Figures
                    items={[
                      ['Demandes', m.suggestions.requests],
                      ['Suggestions gardées', m.suggestions.kept],
                      ['Écartées par le filtre', `${m.suggestions.rejected} (${pct(m.suggestions.rejectedShare)})`],
                      ['Choisies', m.suggestions.chosen],
                      ['Envoyées telles quelles', m.suggestions.sentAsIs],
                      ['Envoyées après réécriture', `${m.suggestions.sentModified} (${pct(m.suggestions.modifiedShare)})`],
                    ]}
                  />
                  <Bars title="Motifs de rejet" items={m.suggestions.reasons} />
                </Card>
                <Card title="Étapes">
                  <Figures
                    items={[
                      ['Changements d’étape', m.stages.changes],
                      ['Conformes à la proposition', m.stages.followedSuggestion],
                    ]}
                  />
                  <Bars title="Étape actuelle des dossiers placés sur la période" items={m.stages.current} />
                  <Bars title="Motifs de perte" items={m.stages.lostReasons} />
                </Card>
                <Card title="Tâches et relances">
                  <Figures
                    items={[
                      ['Créées', m.tasks.created],
                      ['Faites', m.tasks.done],
                      ['À faire', m.tasks.open],
                      ['Annulées par l’équipe', m.tasks.cancelled],
                      ['Relances annulées : le client a répondu', m.tasks.clientReplied],
                    ]}
                  />
                </Card>
                <Card title="Transferts">
                  <Figures
                    items={[
                      ['Proposés', m.transfers.requested],
                      ['Acceptés', m.transfers.accepted],
                      ['Refusés', m.transfers.declined],
                      ['En attente', m.transfers.open],
                    ]}
                  />
                </Card>
              </div>
              <p className="text-center text-[11px] text-slate-500">
                Compté sur le journal du copilote, sans lire aucun message. Rien n’est modifié automatiquement.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
