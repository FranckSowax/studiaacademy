'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Loader2, Megaphone, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { CHANNEL_LABELS, DRIP_CHANNELS, type DripChannel, type DripConfig, type DripPlan, type MediaItem, type MediaPlan } from '@/lib/diffusion/rules'

// Onglet « Diffusion » de la messagerie : campagnes WhatsApp / Facebook / Instagram.
// Spécification : docs/prompts/diffusion-studia-academy.md (§7 du prompt d'origine).

type Counts = Record<DripChannel, number>
interface Summary {
  slot: number
  title: string
  enabled: boolean
  group_name: string | null
  categories: string[]
  products: { enabled: boolean; hours: number[] }
  announcements: { enabled: boolean; hours: number[]; per_slot: number }
  extra_channels: DripChannel[]
  last_run_at: string | null
}
interface Overview {
  installed: boolean
  error?: string
  campaigns: Summary[]
  totals: Counts
  whatsapp: { ok: boolean; status: string; message: string | null }
  groups: { id: string; name: string; participantsCount: number | null }[]
  groups_stale: boolean
  channels: { id: string; name: string }[]
  categories: { name: string; count: number }[]
  media: MediaItem[]
  ready: Record<DripChannel, boolean>
  next_free_slot: number | null
}
interface Detail extends Overview {
  slot: number
  config: DripConfig | null
  category_count: number
  next: DripPlan | null
  next_batch: MediaPlan[]
  volume: Counts
  recent: { note: string | null; done_by: string | null; done_at: string }[]
}
interface LibraryFile {
  id: string
  kind: string
  filename: string | null
  sizeBytes?: number | null
}

/** Au-delà, WhatsApp refuse le fichier : une telle vidéo ne part que sur Facebook et Instagram. */
const WHATSAPP_MAX_BYTES = 16 * 1024 * 1024
const tooBigForWhatsApp = (f?: { kind: string; sizeBytes?: number | null }) => !!f && f.kind === 'video' && (f.sizeBytes ?? 0) > WHATSAPP_MAX_BYTES

const EXTRA: DripChannel[] = ['status', 'channel', 'facebook', 'instagram']
const NAMES: Record<DripChannel, string> = { group: 'Groupe', status: 'Statut', channel: 'Chaîne', facebook: 'Facebook', instagram: 'Instagram' }
const SKIPS: Record<string, string> = {
  disabled: 'flux coupé',
  no_channel: 'aucun canal coché',
  no_publishable_category: 'aucune offre publiable (couverture manquante ?)',
  no_media: 'aucune annonce retenue',
  already_sent_this_hour: 'déjà publié cette heure-ci',
  missing: 'campagne introuvable',
  failed: 'échec, voir le journal',
}

const hoursLabel = (h: number[]) => h.map((x) => `${x}h`).join(', ')
const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? 'GET',
    headers: init?.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Action impossible')
  return data as T
}

export function DiffusionBoard() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [slot, setSlot] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  // WHY: un compteur de rechargement ; la lecture vit dans l'effet (règle react-hooks).
  const [tick, setTick] = useState(0)
  const load = useCallback(() => setTick((t) => t + 1), [])
  useEffect(() => {
    let alive = true
    api<Overview>('/api/inbox/diffusion')
      .then((data) => {
        if (!alive) return
        setOverview(data)
        setError(null)
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Lecture impossible'))
    return () => {
      alive = false
    }
  }, [tick])

  const create = async () => {
    try {
      const { slot: created } = await api<{ slot: number }>('/api/inbox/diffusion', { method: 'POST', body: { create: true } })
      setSlot(created)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création impossible')
    }
  }
  const toggle = async (s: Summary) => {
    try {
      await api('/api/inbox/diffusion', { method: 'POST', body: { slot: s.slot, enabled: !s.enabled } })
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action impossible')
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b bg-white px-4 py-2 dark:bg-slate-900">
        <Link href="/messagerie" className="text-slate-500 hover:text-slate-900" aria-label="Retour à la messagerie">
          <ArrowLeft className="size-5" />
        </Link>
        <Megaphone className="size-5 text-emerald-600" />
        <h1 className="font-semibold">Diffusion</h1>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-5xl space-y-4">
          {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {overview && !overview.whatsapp.ok && (
            <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">⚠️ {overview.whatsapp.message}</p>
          )}
          {!overview && !error && <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />}
          {overview && !overview.installed && <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">{overview.error}</p>}
          {overview?.installed && slot !== null && (
            <CampaignEditor
              slot={slot}
              onBack={() => {
                setSlot(null)
                load()
              }}
            />
          )}
          {overview?.installed && slot === null && <OverviewScreen data={overview} onOpen={setSlot} onCreate={create} onToggle={toggle} />}
        </div>
      </main>
    </div>
  )
}

function OverviewScreen({ data, onOpen, onCreate, onToggle }: { data: Overview; onOpen: (s: number) => void; onCreate: () => void; onToggle: (s: Summary) => void }) {
  return (
    <>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Un groupe WhatsApp = une campagne. Chaque campagne publie dans son groupe les <strong>offres</strong> du catalogue (formations, ateliers
        métier, événements) et ses <strong>annonces</strong> (photos, vidéos), aux heures choisies. Le statut WhatsApp, la chaîne, Facebook et
        Instagram sont des options à cocher dans chaque campagne.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        {data.campaigns.map((c) => (
          <div key={c.slot} className={cn('rounded-lg border bg-white p-4 text-sm dark:bg-slate-900', c.enabled && 'border-emerald-500')}>
            <div className="flex items-start gap-2">
              <button type="button" onClick={() => onOpen(c.slot)} className="text-left font-semibold hover:underline">
                {c.title}
              </button>
              <span className={cn('ml-auto rounded-full px-2 py-0.5 text-xs', c.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600')}>
                {c.enabled ? 'active' : 'en pause'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {c.group_name ?? 'aucun groupe'} · {c.categories.length ? c.categories.join(', ') : 'toutes les catégories'}
            </p>
            <p className="mt-2">
              {c.products.enabled ? `Offres ${c.products.hours.length}×/jour (${hoursLabel(c.products.hours)})` : 'Offres : désactivées'}
            </p>
            <p>
              {c.announcements.enabled
                ? `Annonces ${c.announcements.hours.length}×/jour (${hoursLabel(c.announcements.hours)}) · ${c.announcements.per_slot} par envoi`
                : 'Annonces : désactivées'}
            </p>
            <p className="mt-1 text-xs text-slate-500">{c.extra_channels.length ? c.extra_channels.map((x) => `+ ${NAMES[x]}`).join(' ') : 'Groupe seulement'}</p>
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
              {c.last_run_at ? `Dernier envoi ${when(c.last_run_at)}` : 'Jamais publiée'}
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => onToggle(c)}>
                {c.enabled ? 'Pause' : 'Activer'}
              </Button>
              <Button size="sm" onClick={() => onOpen(c.slot)}>
                Régler
              </Button>
            </div>
          </div>
        ))}
        <button
          type="button"
          disabled={!data.next_free_slot}
          onClick={onCreate}
          className="flex min-h-36 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm text-slate-500 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Plus className="size-5" />
          {data.next_free_slot ? 'Nouvelle campagne' : 'Les 12 emplacements sont pris : supprimez une campagne pour en créer une.'}
        </button>
      </div>
      <div className="rounded-lg border bg-white p-4 text-sm dark:bg-slate-900">
        <p className="font-semibold">Publications par jour, toutes campagnes actives</p>
        <div className="mt-2 flex flex-wrap gap-4">
          {DRIP_CHANNELS.map((c) => (
            <span key={c}>
              {NAMES[c]} <strong>{data.totals[c]}</strong>
            </span>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Le statut, la chaîne, Facebook et Instagram reçoivent la somme de toutes les campagnes qui les ont cochés : gardez ces totaux raisonnables.
        </p>
      </div>
    </>
  )
}

function HourPicker({ value, onChange }: { value: number[]; onChange: (h: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {Array.from({ length: 24 }, (_, h) => {
        const on = value.includes(h)
        return (
          <button
            key={h}
            type="button"
            aria-pressed={on}
            // WHY: au moins une heure reste cochée ; la base retomberait sinon sur les heures par défaut.
            onClick={() => onChange(on ? (value.length > 1 ? value.filter((x) => x !== h) : value) : [...value, h].sort((a, b) => a - b))}
            className={cn('w-10 rounded py-1 text-xs', on ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800')}
          >
            {h}h
          </button>
        )
      })}
    </div>
  )
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4 text-sm dark:bg-slate-900">
      <h2 className="font-semibold">
        {n}. {title}
      </h2>
      {children}
    </section>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function CampaignEditor({ slot, onBack }: { slot: number; onBack: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [draft, setDraft] = useState<DripConfig | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [library, setLibrary] = useState<LibraryFile[]>([])

  const load = useCallback(async () => {
    const d = await api<Detail>(`/api/inbox/diffusion?slot=${slot}`)
    setDetail(d)
    setDraft(d.config)
  }, [slot])
  useEffect(() => {
    load().catch((e) => setNotice(e instanceof Error ? e.message : 'Lecture impossible'))
    api<{ library: LibraryFile[] }>('/api/inbox/diffusion/media')
      .then((d) => setLibrary(d.library))
      .catch(() => setLibrary([]))
  }, [load])

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(detail?.config), [draft, detail])
  if (!detail || !draft) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />
  if (!detail.config) return <p className="text-sm">Campagne introuvable.</p>
  const set = (patch: Partial<DripConfig>) => setDraft({ ...draft, ...patch })

  const act = async (fn: () => Promise<string | null>) => {
    setBusy(true)
    setNotice(null)
    try {
      setNotice(await fn())
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Action impossible')
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    act(async () => {
      await api('/api/inbox/diffusion', { method: 'POST', body: { ...draft, slot } })
      return 'Enregistré.'
    })
  const run = (flux: 'products' | 'announcements', dry: boolean) =>
    act(async () => {
      const { results } = await api<{ results: { flux: string; result: Record<string, unknown> }[] }>('/api/inbox/diffusion/run', {
        method: 'POST',
        body: { slot, flux, dry },
      })
      const r = results[0]?.result ?? {}
      if (r.skipped) return `Rien n'est parti : ${SKIPS[String(r.skipped)] ?? r.skipped}.`
      if (r.dry) return 'Aperçu ci-dessous (prochain envoi).'
      return `Publié : ${String(r.summary)}`
    })
  const media = (method: string, body: Record<string, unknown>) =>
    act(async () => {
      await api('/api/inbox/diffusion/media', { method, body })
      return null
    })
  const remove = () => {
    if (!window.confirm('Supprimer cette campagne ? Son journal reste lisible.')) return
    void api(`/api/inbox/diffusion?slot=${slot}`, { method: 'DELETE' }).then(onBack)
  }
  const reason = (c: DripChannel) =>
    !detail.ready[c] ? (c === 'facebook' || c === 'instagram' ? 'non configuré (jetons Meta)' : c === 'channel' ? 'aucune chaîne' : 'WhatsApp déconnecté') : null
  const canPublish = !dirty && draft.enabled && !busy

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          ← Toutes les campagnes
        </Button>
        <input
          aria-label="Nom de la campagne"
          value={draft.name ?? ''}
          placeholder={`Campagne ${slot}`}
          onChange={(e) => set({ name: e.target.value })}
          className="min-w-0 flex-1 rounded border px-2 py-1 font-semibold"
        />
        <Toggle on={draft.enabled} onChange={(v) => set({ enabled: v })} label="Campagne active" />
        <Button variant="ghost" size="sm" onClick={remove} aria-label="Supprimer la campagne">
          <Trash2 className="size-4 text-red-600" />
        </Button>
      </div>

      <Section n={1} title="Groupe et catégories">
        <select value={draft.group_id ?? ''} onChange={(e) => set({ group_id: e.target.value || null })} className="w-full rounded border px-2 py-1" aria-label="Groupe WhatsApp">
          <option value="">— aucun groupe —</option>
          {detail.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
              {g.participantsCount ? ` (${g.participantsCount})` : ''}
            </option>
          ))}
        </select>
        {detail.groups_stale && <p className="text-xs text-amber-700">WhatsApp ne répond pas : dernière liste de groupes connue.</p>}
        <p className="text-xs text-slate-500">Catégories diffusées (aucune cochée = toutes) :</p>
        <div className="flex flex-wrap gap-3">
          {detail.categories.map((c) => (
            <Toggle
              key={c.name}
              on={draft.categories.includes(c.name)}
              onChange={(v) => set({ categories: v ? [...draft.categories, c.name] : draft.categories.filter((x) => x !== c.name) })}
              label={`${c.name} (${c.count})`}
            />
          ))}
        </div>
      </Section>

      <Section n={2} title="Offres du catalogue">
        <Toggle on={draft.products_enabled} onChange={(v) => set({ products_enabled: v })} label="Offres activées" />
        {!draft.products_enabled && <p className="text-xs text-amber-700">Offres coupées pour ce groupe : rien ne part tant que la case n’est pas cochée (puis Enregistrer).</p>}
        <HourPicker value={draft.product_hours} onChange={(h) => set({ product_hours: h })} />
        <label className="flex items-center gap-2">
          Offres par envoi dans le groupe
          <input type="number" min={1} max={5} value={draft.per_category} onChange={(e) => set({ per_category: Number(e.target.value) })} className="w-16 rounded border px-2 py-1" />
        </label>
        <label className="flex items-center gap-2">
          Position dans la boucle
          <input
            type="number"
            min={1}
            value={(draft.cursor % Math.max(1, detail.category_count)) + 1}
            onChange={(e) => set({ cursor: Math.max(0, Number(e.target.value) - 1) })}
            className="w-16 rounded border px-2 py-1"
          />
          / {detail.category_count}
        </label>
        {detail.next && (
          <p className="text-xs text-slate-500">
            Prochain envoi : <strong>{detail.next.category}</strong> — {detail.next.products.slice(0, draft.per_category).map((p) => p.title).join(' · ')}
          </p>
        )}
      </Section>

      <Section n={3} title="Annonces (photos, vidéos)">
        <Toggle on={draft.announcements_enabled} onChange={(v) => set({ announcements_enabled: v })} label="Annonces activées" />
        <HourPicker value={draft.media_hours} onChange={(h) => set({ media_hours: h })} />
        <div className="flex flex-wrap gap-3">
          <Toggle on={draft.media_scope === 'all'} onChange={(v) => set({ media_scope: v ? 'all' : 'selected' })} label="Toutes les annonces actives" />
          <label className="flex items-center gap-2">
            Par créneau (0 = toutes)
            <input type="number" min={0} max={60} value={draft.media_batch} onChange={(e) => set({ media_batch: Number(e.target.value) })} className="w-16 rounded border px-2 py-1" />
          </label>
        </div>
        <ul className="divide-y rounded border">
          {detail.media.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 p-2">
              {draft.media_scope === 'selected' && (
                <input
                  type="checkbox"
                  aria-label={`Retenir ${m.title}`}
                  checked={draft.media_ids.includes(m.id)}
                  onChange={(e) => set({ media_ids: e.target.checked ? [...draft.media_ids, m.id] : draft.media_ids.filter((x) => x !== m.id) })}
                />
              )}
              <span className="text-xs">{m.kind === 'video' ? '🎬' : '🖼️'}</span>
              <span className="font-medium">{m.title || 'Sans titre'}</span>
              {tooBigForWhatsApp(library.find((f) => f.id === m.id)) && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Plus de 16 Mo : Facebook et Instagram seulement</span>
              )}
              <input
                defaultValue={m.caption}
                aria-label="Légende"
                placeholder="Légende publiée"
                onBlur={(e) => e.target.value !== m.caption && media('PATCH', { id: m.id, caption: e.target.value })}
                className="min-w-0 flex-1 rounded border px-2 py-1 text-xs"
              />
              <Toggle on={m.active} onChange={(v) => media('PATCH', { id: m.id, active: v })} label="active" />
              <button type="button" className="text-xs text-red-600" onClick={() => media('DELETE', { id: m.id })}>
                Retirer
              </button>
            </li>
          ))}
          {detail.media.length === 0 && <li className="p-2 text-xs text-slate-500">Aucune annonce : ajoutez une photo ou une vidéo de la médiathèque.</li>}
        </ul>
        <select
          value=""
          onChange={(e) => e.target.value && media('POST', { id: e.target.value })}
          className="w-full rounded border px-2 py-1"
          aria-label="Ajouter depuis la médiathèque"
        >
          <option value="">+ Ajouter depuis la médiathèque de la messagerie…</option>
          {library
            .filter((f) => !detail.media.some((m) => m.id === f.id))
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.kind === 'video' ? '🎬' : '🖼️'} {f.filename ?? f.id}
                {tooBigForWhatsApp(f) ? ' (plus de 16 Mo : Facebook et Instagram seulement)' : ''}
              </option>
            ))}
        </select>
        {detail.next_batch.length > 0 && (
          <p className="text-xs text-slate-500">Prochain créneau : {detail.next_batch.map((b) => b.item.title || 'annonce').join(' · ')}</p>
        )}
      </Section>

      <Section n={4} title="Publier aussi sur">
        <table className="w-full text-left">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="py-1">Canal</th>
              <th>Offres</th>
              <th>Annonces</th>
            </tr>
          </thead>
          <tbody>
            {EXTRA.map((c) => {
              const why = reason(c)
              return (
                <tr key={c} className="border-t">
                  <td className="py-1">
                    {NAMES[c]} {why && <span className="text-xs text-slate-400">({why})</span>}
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Offres sur ${CHANNEL_LABELS[c]}`}
                      disabled={!!why}
                      checked={draft.products_channels[c]}
                      onChange={(e) => set({ products_channels: { ...draft.products_channels, [c]: e.target.checked } })}
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Annonces sur ${CHANNEL_LABELS[c]}`}
                      disabled={!!why}
                      checked={draft.announce_channels[c]}
                      onChange={(e) => set({ announce_channels: { ...draft.announce_channels, [c]: e.target.checked } })}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap gap-4 text-xs">
          {(['facebook', 'instagram'] as const).map((c) => (
            <span key={c} className="flex flex-wrap gap-3">
              <Toggle
                on={(draft.per_channel[`${c}_posts`] ?? 1) > 0}
                onChange={(v) => set({ per_channel: { ...draft.per_channel, [`${c}_posts`]: v ? 1 : 0 } })}
                label={`${NAMES[c]} offres : publication en plus des stories`}
              />
              <Toggle
                on={draft.announce_posts[c]}
                onChange={(v) => set({ announce_posts: { ...draft.announce_posts, [c]: v } })}
                label={`${NAMES[c]} annonces : publication + story`}
              />
            </span>
          ))}
        </div>
      </Section>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-lg border bg-white p-3 dark:bg-slate-900">
        <Button onClick={save} disabled={!dirty || busy}>
          {dirty ? 'Enregistrer' : 'Enregistré'}
        </Button>
        <Button variant="outline" onClick={() => run('products', true)} disabled={busy || dirty}>
          Aperçu
        </Button>
        <Button variant="outline" onClick={() => run('products', false)} disabled={!canPublish}>
          Publier les offres maintenant
        </Button>
        <Button variant="outline" onClick={() => run('announcements', false)} disabled={!canPublish}>
          Publier les annonces maintenant
        </Button>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {dirty && <span className="text-xs text-amber-700">Enregistrez avant de publier.</span>}
        {!draft.enabled && !dirty && <span className="text-xs text-slate-500">Campagne en pause : activez-la pour publier.</span>}
      </div>
      {notice && <p className="rounded bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800">{notice}</p>}

      <section className="rounded-lg border bg-white p-4 text-sm dark:bg-slate-900">
        <h2 className="font-semibold">Journal</h2>
        <ul className="mt-2 space-y-1 text-xs">
          {detail.recent.map((r, i) => (
            <li key={i}>
              <span className="text-slate-500">{when(r.done_at)}</span> · {r.done_by} · {r.note}
            </li>
          ))}
          {detail.recent.length === 0 && <li className="text-slate-500">Jamais publiée.</li>}
        </ul>
      </section>
    </div>
  )
}
