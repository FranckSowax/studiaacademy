'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  Copy,
  CornerDownLeft,
  CreditCard,
  Eraser,
  LifeBuoy,
  Loader2,
  MessageSquareQuote,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FORMATION_TYPES, FORMATS } from '@/lib/copilot/criteria'
import type { CopilotPanelDto, CopilotPanelResult, FieldView } from '@/lib/copilot/panel-state'
import type { SectionId } from '@/lib/copilot/panel-plan'
import type { SuggestOutcome } from '@/lib/copilot/suggest'
import type { RecommendationsResult } from '@/lib/copilot/recommendations'
import { INTENT_KEYS, INTENTS } from '@/lib/copilot/taxonomy'
import { DossierSection, TasksSection } from './CopilotDossier'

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

/** Choix fermés : ce qui se sélectionne au lieu de se saisir. */
const CHOICES: Record<string, Record<string, string>> = { format: FORMATS, formationType: FORMATION_TYPES }

/** Fait défiler le fil jusqu'au message et le surligne un instant. */
function showMessage(ref: string) {
  const el = document.getElementById(`msg-${ref}`)
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.classList.add('ring-2', 'ring-emerald-500', 'rounded-2xl')
  window.setTimeout(() => el.classList.remove('ring-2', 'ring-emerald-500', 'rounded-2xl'), 1800)
}

type Mutate = (method: 'PUT' | 'DELETE', body: Record<string, unknown>) => Promise<boolean>

const iconButton = 'rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800'

function FieldEditor({ f, busy, onSave, onCancel }: { f: FieldView; busy: boolean; onSave: (value: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(f.value === null ? '' : String(f.value))
  const choices = CHOICES[f.key]
  const input =
    'w-full rounded border bg-white px-1.5 py-0.5 text-sm dark:bg-slate-900'
  return (
    <form
      className="mt-1 flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) onSave(value.trim())
      }}
    >
      {choices ? (
        <select aria-label={f.label} className={input} value={value} onChange={(e) => setValue(e.target.value)} autoFocus>
          <option value="">Choisir…</option>
          {Object.entries(choices).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      ) : (
        <input
          aria-label={f.label}
          className={input}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          type={f.key === 'period' ? 'month' : f.key === 'budgetMax' || f.key === 'participants' ? 'number' : 'text'}
          min={f.key === 'participants' || f.key === 'budgetMax' ? 1 : undefined}
          maxLength={120}
          autoFocus
        />
      )}
      <Button type="submit" size="icon-sm" disabled={busy || !value.trim()} aria-label="Enregistrer">
        {busy ? <Loader2 className="animate-spin" /> : <Check />}
      </Button>
      <Button type="button" size="icon-sm" variant="ghost" onClick={onCancel} aria-label="Annuler">
        <X />
      </Button>
    </form>
  )
}

function FieldRow({ f, mutate }: { f: FieldView; mutate: Mutate }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const act = async (method: 'PUT' | 'DELETE', body: Record<string, unknown>) => {
    setBusy(true)
    const ok = await mutate(method, { kind: f.kind, key: f.key, ...body })
    setBusy(false)
    if (ok) setEditing(false)
  }
  const canConfirm = (f.state === 'detected' || f.state === 'uncertain') && f.value !== null
  const canClear = f.value !== null
  const canReset = f.state === 'corrected' || f.state === 'confirmed' || f.state === 'cleared'

  return (
    <li className="py-1.5">
      <div className="flex items-start gap-2">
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
      </div>
      {!editing && (
        <div className="mt-0.5 flex justify-end gap-0.5">
          {canConfirm && (
            <button type="button" className={iconButton} disabled={busy} onClick={() => act('PUT', { state: 'confirmed', value: f.value })} title="Confirmer" aria-label={`Confirmer : ${f.label}`}>
              <Check className="size-3.5" />
            </button>
          )}
          <button type="button" className={iconButton} disabled={busy} onClick={() => setEditing(true)} title="Corriger" aria-label={`Corriger : ${f.label}`}>
            <Pencil className="size-3.5" />
          </button>
          {canClear && (
            <button type="button" className={iconButton} disabled={busy} onClick={() => act('PUT', { state: 'cleared' })} title="Effacer" aria-label={`Effacer : ${f.label}`}>
              <Eraser className="size-3.5" />
            </button>
          )}
          {canReset && (
            <button type="button" className={iconButton} disabled={busy} onClick={() => act('DELETE', {})} title="Rendre à l’analyse" aria-label={`Rendre à l’analyse : ${f.label}`}>
              <RotateCcw className="size-3.5" />
            </button>
          )}
        </div>
      )}
      {editing && <FieldEditor f={f} busy={busy} onSave={(value) => act('PUT', { state: 'corrected', value })} onCancel={() => setEditing(false)} />}
    </li>
  )
}

function IntentEditor({ p, mutate }: { p: CopilotPanelDto; mutate: Mutate }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const act = async (method: 'PUT' | 'DELETE', body: Record<string, unknown>) => {
    setBusy(true)
    if (await mutate(method, { kind: 'intent', key: 'intent', ...body })) setOpen(false)
    setBusy(false)
  }
  if (!open) {
    return (
      <span className="ml-auto flex gap-0.5">
        <button type="button" className={iconButton} onClick={() => setOpen(true)} title="Corriger l’intention" aria-label="Corriger l’intention">
          <Pencil className="size-3.5" />
        </button>
        {p.intentSource === 'forced' && (
          <button type="button" className={iconButton} disabled={busy} onClick={() => act('DELETE', {})} title="Rendre l’intention à l’analyse" aria-label="Rendre l’intention à l’analyse">
            <RotateCcw className="size-3.5" />
          </button>
        )}
      </span>
    )
  }
  return (
    <span className="mt-1 flex w-full items-center gap-1">
      <select
        aria-label="Intention"
        autoFocus
        defaultValue={p.intent}
        disabled={busy}
        className="w-full rounded border bg-white px-1.5 py-0.5 text-sm dark:bg-slate-900"
        onChange={(e) => act('PUT', { state: 'corrected', value: e.target.value })}
      >
        {INTENT_KEYS.map((k) => (
          <option key={k} value={k}>
            {INTENTS[k].label}
          </option>
        ))}
      </select>
      <Button type="button" size="icon-sm" variant="ghost" onClick={() => setOpen(false)} aria-label="Annuler">
        <X />
      </Button>
    </span>
  )
}

function NextQuestion({ question, onInsert }: { question: string; onInsert?: (text: string) => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-2 rounded border border-amber-200 bg-white p-2 dark:border-amber-900 dark:bg-slate-900">
      <p className="text-sm">{question}</p>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {onInsert && (
          <Button size="sm" variant="outline" onClick={() => onInsert(question)}>
            <CornerDownLeft /> Mettre dans la réponse
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            await navigator.clipboard.writeText(question)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? 'Copiée' : 'Copier'}
        </Button>
      </div>
    </div>
  )
}

type Suggestion = { strategy: string; text: string }

/**
 * Réponses suggérées : à la demande (un appel au modèle par clic, borné par
 * jour). Le code a déjà écarté ce qui contenait un montant, une date, un lien
 * ou une promesse ; l'écran dit combien. « Utiliser » remplit la zone de
 * réponse : un humain relit et envoie.
 */
/**
 * Recommandations du catalogue : trois offres au plus, classées par des règles
 * visibles, avec critères remplis, écarts et fraîcheur. La fiche (prix, lien)
 * est composée par le système ; « Mettre dans la réponse » ne l'envoie pas.
 */
function RecommendationsSection({
  conversationId,
  criteriaKey,
  onInsert,
}: {
  conversationId: string
  /** Change quand les critères changent : la liste se recalcule. */
  criteriaKey: string
  onInsert?: (text: string) => void
}) {
  // Chaque réponse est rangée avec la demande qu'elle sert : une réponse d'une
  // autre conversation ou d'anciens critères ne s'affiche jamais.
  const requestKey = `${conversationId}|${criteriaKey}`
  const [loaded, setLoaded] = useState<{ key: string; result: RecommendationsResult | null; error: string | null } | null>(null)
  const [showRules, setShowRules] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(`/api/inbox/conversations/${conversationId}/copilot/recommendations`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Recommandations indisponibles')
        if (alive) setLoaded({ key: requestKey, result: data.result, error: null })
      })
      .catch((e) => {
        if (alive) setLoaded({ key: requestKey, result: null, error: e instanceof Error ? e.message : 'Recommandations indisponibles' })
      })
    return () => {
      alive = false
    }
  }, [conversationId, requestKey])

  const current = loaded?.key === requestKey ? loaded : null
  const result = current?.result ?? null
  const error = current?.error ?? null

  return (
    <section aria-label="Recommandations" className="rounded-lg border bg-white p-3 dark:bg-slate-900">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
        <ShoppingBag className="size-3.5" /> Recommandations
      </h3>
      {!result && !error && <Loader2 className="mt-2 size-4 animate-spin text-slate-400" />}
      {error && <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
      {result?.status === 'skipped' && <p className="mt-1 text-xs text-slate-500">{result.message}</p>}
      {result?.status === 'ok' && result.items.length === 0 && (
        <p className="mt-1 text-xs text-slate-500">Aucune offre ne correspond aux critères connus : utilisez l’exploration libre.</p>
      )}
      {result?.status === 'ok' && result.items.length > 0 && (
        <>
          <ul className="mt-2 space-y-2">
            {result.items.map((r) => (
              <li key={r.key} className="rounded border p-2">
                <div className="flex items-start justify-between gap-2">
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold hover:underline">
                    {r.title}
                  </a>
                  <span className="shrink-0 rounded bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-800">{r.score}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {r.groupLabel} · {r.priceLabel}
                  {r.dateLabel ? ` · ${r.dateLabel}` : ''}
                  {r.place ? ` · ${r.place}` : ''}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.matched.map((m) => (
                    <span key={m.label} className="rounded bg-emerald-50 px-1.5 text-[10px] text-emerald-800">
                      ✓ {m.label} +{m.weight}
                    </span>
                  ))}
                  {r.gaps.map((g) => (
                    <span key={g} className="rounded bg-amber-50 px-1.5 text-[10px] text-amber-800">
                      {g}
                    </span>
                  ))}
                </div>
                <p className="mt-0.5 text-[10px] text-slate-400">{r.freshness}</p>
                {onInsert && (
                  <Button size="sm" variant="outline" className="mt-1.5" onClick={() => onInsert(r.presentation)}>
                    <CornerDownLeft /> Mettre dans la réponse
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="mt-2 text-[11px] text-slate-500 underline" onClick={() => setShowRules((s) => !s)}>
            {showRules ? 'Masquer' : 'Voir'} les règles du classement
          </button>
          {showRules && (
            <p className="mt-1 text-[11px] text-slate-500">
              Format respecté obligatoirement, puis : {result.rules.map((r) => `${r.label} +${r.weight}`).join(', ')}.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function SuggestionsSection({
  conversationId,
  messageCount,
  onUse,
}: {
  conversationId: string
  messageCount: number
  onUse: (s: Suggestion) => void
}) {
  const [result, setResult] = useState<{ outcome: SuggestOutcome; at: Date; count: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setResult(null)
    setError(null)
  }, [conversationId])

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/inbox/conversations/${conversationId}/copilot/suggestions`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Suggestions indisponibles')
      setResult({ outcome: data.outcome, at: new Date(), count: messageCount })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Suggestions indisponibles')
    } finally {
      setLoading(false)
    }
  }

  const o = result?.outcome
  return (
    <section aria-label="Réponses suggérées" className="rounded-lg border bg-white p-3 dark:bg-slate-900">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
        <MessageSquareQuote className="size-3.5" /> Réponses suggérées
      </h3>
      {error && <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
      {o?.status === 'skipped' && <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{o.message}</p>}
      {o?.status === 'ok' && (
        <>
          {o.suggestions.length === 0 && <p className="mt-1 text-xs text-slate-500">Aucune proposition valable cette fois.</p>}
          <ul className="mt-2 space-y-2">
            {o.suggestions.map((s) => (
              <li key={s.strategy} className="rounded border p-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                  {s.label}
                  {s.source === 'copilot' && <span className="ml-1 font-normal normal-case text-slate-500">· question du copilote</span>}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm">{s.text}</p>
                <Button size="sm" variant="outline" className="mt-1.5" onClick={() => onUse(s)}>
                  <CornerDownLeft /> Utiliser
                </Button>
              </li>
            ))}
          </ul>
          {o.rejectedTotal > 0 && (
            <p className="mt-2 text-[11px] text-slate-500">
              {o.rejectedTotal} proposition{o.rejectedTotal > 1 ? 's' : ''} écartée{o.rejectedTotal > 1 ? 's' : ''} par le filtre (
              {o.rejected.map((r) => `${r.label} : ${r.count}`).join(', ')}).
            </p>
          )}
        </>
      )}
      {result && result.count !== messageCount && <p className="mt-1 text-[11px] text-amber-700">Nouveau message depuis : proposez de nouveau.</p>}
      <Button size="sm" variant={o ? 'ghost' : 'outline'} className="mt-2" onClick={run} disabled={loading}>
        {loading ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {loading ? 'Rédaction…' : o ? 'Proposer d’autres réponses' : 'Proposer des réponses'}
      </Button>
      <p className="mt-1 text-[10px] text-slate-400">Jamais de prix, de date ni de lien : ils viennent du panier et des fiches.</p>
    </section>
  )
}

interface CopilotPanelProps {
  conversationId: string
  /** Nombre de messages du fil : quand il change, le panneau se met à jour. */
  messageCount: number
  onClose?: () => void
  /** Place un texte dans la zone de réponse (jamais d'envoi). */
  onInsert?: (text: string) => void
  /** Une réponse suggérée est choisie : elle va dans la zone de réponse (jamais d'envoi). */
  onUseSuggestion?: (s: Suggestion) => void
}

/**
 * Panneau latéral du copilote : ce que veut le contact, ce qu'on sait, ce
 * qui manque, quoi faire ensuite. Les corrections de l'équipe priment sur
 * l'analyse. N'envoie jamais rien au client.
 */
export function CopilotPanel({ conversationId, messageCount, onClose, onInsert, onUseSuggestion }: CopilotPanelProps) {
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

  const mutate: Mutate = useCallback(
    async (method, body) => {
      try {
        const res = await fetch(`/api/inbox/conversations/${conversationId}/copilot/fields`, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        const data = await res.json()
        if (currentId.current !== conversationId) return false
        if (!res.ok) throw new Error(data.error ?? 'Enregistrement impossible')
        setPanel(data.panel)
        setError(null)
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Enregistrement impossible')
        return false
      }
    },
    [conversationId],
  )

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
            <IntentEditor key={`${p.intent}:${p.intentSource}`} p={p} mutate={mutate} />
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

        {/* Réponses suggérées : jamais pour une réclamation (passage de main) */}
        {onUseSuggestion && !INTENTS[p.intent].handover && (
          <SuggestionsSection conversationId={conversationId} messageCount={messageCount} onUse={onUseSuggestion} />
        )}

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
              {s.id === 'qualification' && p.qualification.nextQuestion ? (
                <>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Question à poser :</p>
                  <NextQuestion question={p.qualification.nextQuestion} onInsert={onInsert} />
                </>
              ) : (
                <p className="mt-1 text-sm">{s.hint}</p>
              )}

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

        {/* Recommandations : seulement quand l'offre est prête à être proposée */}
        {p.sections.some((s) => s.id === 'offers' && s.state === 'ready') && (
          <RecommendationsSection
            conversationId={conversationId}
            criteriaKey={p.criteria.map((c) => `${c.key}=${String(c.value)}:${c.state}`).join('|')}
            onInsert={onInsert}
          />
        )}

        {/* Dossier et tâches : étape choisie par l'équipe, relances datées (rien ne part seul) */}
        <DossierSection
          conversationId={conversationId}
          refreshKey={[p.intent, ...[...p.criteria, ...p.facts].map((f) => `${f.key}=${String(f.value)}:${f.state}`)].join('|')}
        />
        <TasksSection
          conversationId={conversationId}
          suggestedKind={p.sections.some((s) => s.id === 'handover') ? 'verification' : 'follow_up'}
          onInsert={onInsert}
        />

        {/* Ce qu'on sait — modifiable : la correction de l'équipe prime */}
        {(p.criteria.length > 0 || p.facts.length > 0) && (
          <section aria-label="Informations" className="rounded-lg border bg-white p-3 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <UserRound className="size-3.5" /> Ce qu’on sait
            </h3>
            <ul className="mt-1 divide-y">
              {[...p.criteria, ...p.facts].map((f) => (
                <FieldRow key={`${f.kind}:${f.key}:${f.state}:${String(f.value)}`} f={f} mutate={mutate} />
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
