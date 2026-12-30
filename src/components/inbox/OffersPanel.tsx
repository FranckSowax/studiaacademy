'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, FilePlus2, Loader2, Plus, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/config/app-config'
import {
  MAX_INTRO,
  MAX_SELECTION,
  OFFER_GROUPS,
  offerDate,
  offerPrice,
  selectionTotal,
  type Offer,
} from '@/lib/inbox/offers-rules'
import type { ThreadMessageDto } from '@/lib/inbox/dto'

/** Catalogue chargé une fois par page, partagé par les panneaux de la messagerie. */
let cache: Promise<Offer[]> | null = null
function fetchOffers(): Promise<Offer[]> {
  cache ??= fetch('/api/inbox/offers')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('indisponible'))))
    .then((d) => (d.items ?? []) as Offer[])
    .catch((e) => {
      cache = null
      throw e
    })
  return cache
}

/** Offres proposables (null pendant le chargement, [] si indisponibles). */
export function useOffers(): Offer[] | null {
  const [offers, setOffers] = useState<Offer[] | null>(null)
  useEffect(() => {
    let actif = true
    fetchOffers()
      .then((items) => actif && setOffers(items))
      .catch(() => actif && setOffers([]))
    return () => {
      actif = false
    }
  }, [])
  return offers
}

export const firstNameOf = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || null

interface OffersPanelProps {
  conversationId: string
  contact: { name: string | null; phone: string | null }
  /** Prépare une proposition : présentation dans le brouillon et cover jointe (jamais d'envoi direct). */
  onPropose: (offer: Offer) => void
  onSent: (message: ThreadMessageDto | null) => void
}

/**
 * Catalogue de la messagerie : formations en ligne, ateliers métier et
 * événements. Chaque offre se propose dans le brouillon ou s'ajoute à une
 * sélection (le panier), envoyée ensuite au client par WhatsApp.
 */
export function OffersPanel({ conversationId, contact, onPropose, onSent }: OffersPanelProps) {
  const offers = useOffers()
  const [selected, setSelected] = useState<string[]>([])
  const [intro, setIntro] = useState('')
  const [covers, setCovers] = useState(true)
  const [sending, setSending] = useState(false)
  /** Identifiant de l'envoi en cours : gardé jusqu'au succès (rien ne part deux fois). */
  const requestIdRef = useRef<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  // Changement de conversation : on repart d'une sélection vide.
  useEffect(() => {
    setSelected([])
    setIntro('')
    setNotice(null)
  }, [conversationId])

  const picked = useMemo(
    () => selected.map((k) => offers?.find((o) => o.key === k)).filter((o): o is Offer => !!o),
    [selected, offers],
  )
  const firstName = firstNameOf(contact.name)

  if (!offers) return <Loader2 className="size-4 animate-spin text-slate-400" />
  if (offers.length === 0) return <p className="text-xs text-slate-500">Aucune offre publiée pour l’instant.</p>

  const toggle = (key: string) => {
    setNotice(null)
    setSelected((list) => (list.includes(key) ? list.filter((k) => k !== key) : list.length >= MAX_SELECTION ? list : [...list, key]))
  }

  const send = async () => {
    setSending(true)
    setNotice(null)
    try {
      const res = await fetch(`/api/inbox/conversations/${conversationId}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'selection',
          keys: selected,
          intro: intro.trim() || undefined,
          covers,
          firstName: firstName ?? undefined,
          requestId: (requestIdRef.current ??= crypto.randomUUID()),
        }),
      })
      const d = await res.json()
      if (!res.ok || !d.ok) throw new Error(d.error ?? "L'envoi a échoué")
      requestIdRef.current = null
      setNotice({ ok: true, text: `${d.sent} message${d.sent > 1 ? 's' : ''} envoyé${d.sent > 1 ? 's' : ''} au client.` })
      setSelected([])
      setIntro('')
      onSent(d.message ?? null)
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : "L'envoi a échoué" })
      onSent(null)
    } finally {
      setSending(false)
    }
  }

  const messages = picked.length === 0 ? 0 : picked.length + (picked.length > 1 || intro.trim() ? 1 : 0) + 1

  return (
    <div className="space-y-3">
      {OFFER_GROUPS.map(({ group, label }) => {
        const items = offers.filter((o) => o.group === group)
        if (items.length === 0) return null
        return (
          <section key={group} aria-label={label}>
            <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">{label}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {items.map((o) => {
                const on = selected.includes(o.key)
                return (
                  <li key={o.key} className={cn('flex gap-2 rounded-lg border bg-white p-2 dark:bg-slate-900', on && 'ring-2 ring-emerald-600')}>
                    <div className="h-14 w-24 shrink-0 overflow-hidden rounded bg-slate-200">
                      {o.cover && (
                        // eslint-disable-next-line @next/next/no-img-element -- cover hébergée hors du domaine d'images configuré
                        <img src={o.cover} alt="" className="size-full object-cover" loading="lazy" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs font-semibold text-slate-900 dark:text-slate-100">{o.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {[offerPrice(o), offerDate(o.date), o.place].filter(Boolean).join(' · ')}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => onPropose(o)}>
                          <FilePlus2 /> Proposer
                        </Button>
                        <Button
                          variant={on ? 'secondary' : 'outline'}
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          aria-pressed={on}
                          disabled={!on && selected.length >= MAX_SELECTION}
                          onClick={() => toggle(o.key)}
                        >
                          {on ? <Check /> : <Plus />} {on ? 'Dans le panier' : 'Ajouter au panier'}
                        </Button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      <section aria-label="Panier" className="rounded-lg border bg-white p-3 dark:bg-slate-900">
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Panier : {picked.length} offre{picked.length > 1 ? 's' : ''} sur {MAX_SELECTION}
          {picked.length > 0 && ` · total ${selectionTotal(picked) > 0 ? formatMoney(selectionTotal(picked)) : 'gratuit'}`}
        </p>
        {picked.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">Ajoutez des offres au panier : le client reçoit les fiches, puis le lien de son panier sur le site pour s’inscrire.</p>
        ) : (
          <>
            <ul className="mt-1 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
              {picked.map((o) => (
                <li key={o.key}>• {o.title} — {offerPrice(o)}</li>
              ))}
            </ul>
            <Input
              className="mt-2"
              value={intro}
              maxLength={MAX_INTRO}
              onChange={(e) => setIntro(e.target.value)}
              placeholder={`Mot d’accueil (facultatif) — par défaut : « Bonjour${firstName ? ` ${firstName}` : ''} 👋 Voici la sélection… »`}
              aria-label="Mot d’accueil"
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={covers} onChange={(e) => setCovers(e.target.checked)} />
                Joindre la cover de chaque offre
              </label>
              <Button size="sm" className="ml-auto" disabled={sending} onClick={send}>
                {sending ? <Loader2 className="animate-spin" /> : <Send />}
                Envoyer par WhatsApp ({messages} message{messages > 1 ? 's' : ''})
              </Button>
            </div>
          </>
        )}
        {notice && (
          <p role="status" className={cn('mt-2 text-xs', notice.ok ? 'text-emerald-700' : 'text-red-600')}>
            {notice.text}
          </p>
        )}
      </section>
    </div>
  )
}
