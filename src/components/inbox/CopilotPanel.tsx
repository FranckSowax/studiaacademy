'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  CreditCard,
  LifeBuoy,
  Loader2,
  MessageSquareQuote,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { CopilotPanelResult, FieldView } from '@/lib/copilot/panel-state'
import type { SectionId } from '@/lib/copilot/panel-plan'

interface Outcome {
  status: 'analyzed' | 'skipped'
  code?: string
  message?: string
}

const SOURCE_LABEL = {
  forced: 'Corrigée par l’équipe',
  model: 'Analyse',
  legacy: 'Ancienne qualification',
  none: 'Pas encore analysée',
} as const

const SECTION_META: Record<SectionId, { title: string; Icon: typeof Sparkles }> = {
  handover: { title: 'Passage de main', Icon: AlertTriangle },
  qualification: { title: 'Qualification', Icon: ClipboardList },
  offers: { title: 'Offre', Icon: ShoppingBag },
  company: { title: 'Dossier entreprise', Icon: Building2 },
  off_catalog: { title: 'Recherche client', Icon: Search },
  payment: { title: 'Paiement', Icon: CreditCard },
  support: { title: 'Suivi client', Icon: LifeBuoy },
  explore: { title: 'Catalogue', Icon: Search },
}

const STATE_STYLE: Record<FieldView['state'], string> = {
  detected: 'bg-sky-50 text-sky-800',
  uncertain: 'bg-amber-50 text-amber-800',
  corrected: 'bg-violet-50 text-violet-800',
  confirmed: 'bg-emerald-50 text-emerald-800',
  cleared: 'bg-slate-100 text-slate-500',
  unknown: 'bg-slate-100 text-slate-500',
}

/** Fait défiler le fil jusqu'au message et le surligne un instant. */
function showMessage(ref: string) {
  const el = document.getElementById(`msg-${ref}`)
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.classList.add('ring-2', 'ring-emerald-500', 'rounded-2xl')
  window.setTimeout(() => el.classList.remove('ring-2', 'ring-emerald-500', 'rounded-2xl'), 1800)
}

function FieldRow({ f }: { f: FieldView }) {
  return (
    <li className="flex items-start gap-2 py-1">
      <span className="w-28 shrink-0 text-xs text-slate-500">{f.label}</span>
      <span className="min-w-0 flex-1 text-sm">
        {f.display ?? <span className="text-slate-400">—</span>}
        {f.sourceRef && (
          <button
            type="button"
            onClick={() => showMessage(f.sourceRef as string)}
            className="ml-1 text-[11px] text-emerald-700 underline hover:text-emerald-900"
            title="Voir le message d’où vient cette information"
          >
            voir
          </button>
        )}
      </span>
      <span className={cn('shrink-0 rounded px-1.5 text-[10px] font-medium', STATE_STYLE[f.state])}>{f.stateLabel}</span>
    </li>
  )
}

interface CopilotPanelProps {
  conversationId: string
  /** Nombre de messages du fil : quand il change, le panneau se met à jour. */
  messageCount: number
  onClose?: () => void
}

/**
 * Panneau latéral du copilote, en lecture : ce que veut le contact, ce qu'on
 * sait, ce qui manque, quoi faire ensuite. N'envoie jamais rien.
 */
export function CopilotPanel({ conversationId, messageCount, onClose }: CopilotPanelProps) {
  const [panel, setPanel] = useState<CopilotPanelResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const currentId = useRef(conversationId)
  /** Analyse automatique : une seule tentative par état du fil (pas de boucle). */
  const autoTried = useRef<string | null>(null)

  const analyze = useCallback(async () => {
    setRunning(true)
    setOutcome(null)
    try {
      const res = await fetch(`/api/inbox/conversations/${conversationId}/copilot`, { method: 'POST' })
      const data = await res.json()
      if (currentId.current !== conversationId) return
      if (!res.ok) throw new Error(data.error ?? 'Analyse impossible')
      setPanel(data.panel)
      setOutcome(data.outcome ?? null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analyse impossible')
    } finally {
      setRunning(false)
    }
  }, [conversationId])

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/inbox/conversations/${conversationId}/copilot`, { cache: 'no-store' })
      const data = await res.json()
      if (currentId.current !== conversationId) return
      if (!res.ok) throw new Error(data.error ?? 'Lecture impossible')
      setPanel(data.panel)
      setError(null)
      const key = `${conversationId}:${messageCount}`
      if (data.panel?.enabled && data.panel.need && autoTried.current !== key) {
        autoTried.current = key
        void analyze()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lecture impossible')
    }
  }, [conversationId, messageCount, analyze])

  useEffect(() => {
    if (currentId.current !== conversationId) {
      currentId.current = conversationId
      setPanel(null)
      setOutcome(null)
      setError(null)
    }
    void load()
  }, [conversationId, load])

  const header = (
    <div className="flex items-center gap-2 border-b px-3 py-2">
      <Sparkles className="size-4 text-emerald-600" />
      <h2 className="text-sm font-semibold">Copilote</h2>
      {running && <Loader2 className="size-3.5 animate-spin text-slate-400" aria-label="Analyse en cours" />}
      {onClose && (
        <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={onClose} aria-label="Fermer le copilote">
          <X />
        </Button>
      )}
    </div>
  )

  if (!panel) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <div className="flex flex-1 items-center justify-center p-4 text-center text-sm">
          {error ? <p className="text-red-600">{error}</p> : <Loader2 className="size-5 animate-spin text-slate-400" />}
        </div>
      </div>
    )
  }

  if (!panel.enabled) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <p className="p-4 text-sm text-slate-500">Le copilote est coupé dans les réglages.</p>
      </div>
    )
  }

  const p = panel
  const done = p.qualification.required.filter((r) => r.known).length

  return (
    <div className="flex h-full flex-col">
      {header}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-sm">
        {error && <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
        {outcome?.status === 'skipped' && outcome.message && (
          <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{outcome.message}</p>
        )}

        {/* Ce que veut le contact */}
        <section aria-label="Intention" className="rounded-lg border bg-white p-3 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold">{p.intentLabel}</span>
            <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {SOURCE_LABEL[p.intentSource]}
            </span>
            {p.confidenceLabel && <span className="text-[11px] text-slate-500">confiance {p.confidenceLabel.toLowerCase()}</span>}
            {p.language && p.language !== 'fr' && (
              <span className="rounded bg-sky-50 px-1.5 text-[10px] font-medium uppercase text-sky-800">{p.language}</span>
            )}
          </div>
          {p.secondaryIntents.length > 0 && (
            <p className="mt-1 text-xs text-slate-500">Aussi : {p.secondaryIntents.map((s) => s.label).join(', ')}</p>
          )}
          {p.summary && <p className="mt-2 text-sm">{p.summary}</p>}
          {p.evidenceRefs.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <MessageSquareQuote className="size-3.5 text-slate-400" />
              <span className="text-[11px] text-slate-500">Fondée sur :</span>
              {p.evidenceRefs.map((ref, i) => (
                <button
                  key={ref}
                  type="button"
                  onClick={() => showMessage(ref)}
                  className="rounded bg-emerald-50 px-1.5 text-[11px] text-emerald-800 hover:bg-emerald-100"
                >
                  message {i + 1}
                </button>
              ))}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2">
            <p className="text-[10px] text-slate-500">
              {p.analysis
                ? `Analysé le ${new Date(p.analysis.analyzedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${
                    p.analysis.costAmount === null ? 'coût inconnu' : `${p.analysis.costAmount} ${p.analysis.costCurrency ?? ''}`
                  }`
                : 'Pas encore analysée par le copilote.'}
              {p.needLabel && <span className="block text-amber-700">À refaire : {p.needLabel}</span>}
            </p>
            <Button size="sm" variant="outline" onClick={analyze} disabled={running}>
              {running ? <Loader2 className="animate-spin" /> : <RefreshCw />} {p.analysis ? 'Ré-analyser' : 'Analyser'}
            </Button>
          </div>
        </section>

        {/* Sections pilotées par l'intention */}
        {p.sections.map((s) => {
          const { title, Icon } = SECTION_META[s.id]
          return (
            <section
              key={s.id}
              aria-label={title}
              className={cn(
                'rounded-lg border p-3',
                s.state === 'needs_info' && 'border-amber-300 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/40',
                s.state === 'ready' && 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/40',
                s.id === 'handover' && 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40',
                s.state === 'info' && s.id !== 'handover' && 'bg-white dark:bg-slate-900',
              )}
            >
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <Icon className="size-3.5" /> {title}
                {s.id === 'qualification' && (
                  <span className="ml-auto font-normal normal-case tracking-normal text-slate-500">
                    {done}/{p.qualification.required.length}
                  </span>
                )}
              </h3>
              <p className="mt-1 text-sm">{s.hint}</p>

              {s.id === 'qualification' && (
                <ul className="mt-2 space-y-0.5">
                  {p.qualification.required.map((r) => (
                    <li key={`${r.kind}:${r.key}`} className="flex items-center gap-1.5 text-xs">
                      {r.known ? (
                        <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" aria-label="Connue" />
                      ) : (
                        <CircleDashed className="size-3.5 shrink-0 text-slate-400" aria-label="Manquante" />
                      )}
                      <span className={r.known ? 'text-slate-600' : 'font-medium'}>{r.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              {s.id === 'company' && (
                <Link href="/admin/entreprise" className="mt-1 inline-block text-xs text-emerald-700 underline">
                  Ouvrir l’espace Entreprise
                </Link>
              )}
            </section>
          )
        })}

        {/* Ce qu'on sait */}
        {(p.criteria.length > 0 || p.facts.length > 0) && (
          <section aria-label="Informations" className="rounded-lg border bg-white p-3 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <UserRound className="size-3.5" /> Ce qu’on sait
            </h3>
            <ul className="mt-1 divide-y">
              {[...p.criteria, ...p.facts].map((f) => (
                <FieldRow key={f.key} f={f} />
              ))}
            </ul>
          </section>
        )}

        <p className="px-1 text-[10px] text-slate-400">
          Le copilote prépare, l’équipe décide : rien n’est envoyé au client sans vous.
        </p>
      </div>
    </div>
  )
}
