import Link from 'next/link'
import {
  ArrowRight, CheckCircle2, ExternalLink, Handshake, Mailbox, Megaphone, MessageCircle, Send, Trophy, UsersRound, type LucideIcon,
} from 'lucide-react'
import { CourrierDepose } from '@/components/admin/dashboard/CourrierDepose'
import type { CleFenetre, Fenetre, Tache } from '@/lib/admin/taches'

const ICONES: Record<CleFenetre, LucideIcon> = {
  messages: Send,
  rh: UsersRound,
  courriers: Mailbox,
  suites: Handshake,
  publications: Megaphone,
  concours: Trophy,
  whatsapp: MessageCircle,
}
const VISIBLES = 4

function Ligne({ t }: { t: Tache }) {
  return (
    <li className="flex items-center gap-1">
      <Link href={t.href} className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#fff7ed]">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-[#0b0b0b] group-hover:text-[#a84d16]" title={t.titre}>{t.titre}</span>
          <span className="block truncate text-xs text-[#52514e]" title={t.detail}>
            {t.etiquette && <span className={`font-semibold ${t.urgent ? 'text-[#b42318]' : 'text-[#a84d16]'}`}>{t.etiquette} · </span>}
            {t.detail}
          </span>
        </span>
        {!t.externe && !t.courrierPour && <ArrowRight className="h-4 w-4 flex-shrink-0 text-[#898781] group-hover:text-[#a84d16]" aria-hidden />}
      </Link>
      {t.externe && (
        <a
          href={t.externe.href}
          target="_blank"
          rel="noreferrer"
          aria-label={t.externe.label}
          title={t.externe.label}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl text-[#52514e] hover:bg-[#fff7ed] hover:text-[#a84d16]"
        >
          <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      )}
      {t.courrierPour && <CourrierDepose companyId={t.courrierPour} entreprise={t.titre} />}
    </li>
  )
}

function CarteFenetre({ f }: { f: Fenetre }) {
  const Icone = ICONES[f.cle]
  const reste = f.taches.slice(VISIBLES)
  const lien = 'inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-[#a84d16] hover:underline'
  return (
    <section aria-labelledby={`taches-${f.cle}`} className="flex min-w-0 flex-col rounded-2xl border border-[#f0ebe3] bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[#fff7ed]">
          <Icone className="h-4 w-4 text-[#e97e42]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h4 id={`taches-${f.cle}`} className="font-semibold text-[#0b0b0b]">{f.titre}</h4>
          <p className="text-xs text-[#52514e]">{f.par} · {f.aide}</p>
        </div>
        {!f.indisponible && (
          <span className="rounded-full bg-[#fff1e7] px-2.5 py-0.5 text-sm font-bold tabular-nums text-[#a84d16]" aria-label={`${f.taches.length} à faire`}>
            {f.taches.length}
          </span>
        )}
      </div>
      {f.indisponible ? (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">Lecture impossible pour le moment. Rechargez la page.</p>
      ) : (
        <>
          <ul className="-mx-2 mt-3 space-y-0.5">{f.taches.slice(0, VISIBLES).map((t) => <Ligne key={t.id} t={t} />)}</ul>
          {reste.length > 0 && (
            <details className="-mx-2 mt-0.5">
              <summary className="min-h-9 cursor-pointer rounded-xl px-2 py-2 text-sm text-[#52514e] hover:bg-[#fbf8f3]">
                {reste.length} de plus
              </summary>
              <ul className="max-h-72 space-y-0.5 overflow-y-auto">{reste.map((t) => <Ligne key={t.id} t={t} />)}</ul>
            </details>
          )}
        </>
      )}
      <div className="mt-auto pt-3">
        {f.toutVoir.externe ? (
          <a href={f.toutVoir.href} target="_blank" rel="noreferrer" className={lien}>{f.toutVoir.label} <ExternalLink className="h-4 w-4" aria-hidden /></a>
        ) : (
          <Link href={f.toutVoir.href} className={lien}>{f.toutVoir.label} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        )}
      </div>
    </section>
  )
}

/**
 * « À faire » : une fenêtre par type de tâche préparée par les agents, chaque
 * ligne ouvrant sa fiche. Les fenêtres vides se résument à une ligne « À jour ».
 *
 * @example
 * <FenetresTaches fenetres={await lireFenetres(admin, new Date())} />
 */
export function FenetresTaches({ fenetres }: { fenetres: Fenetre[] }) {
  const actives = fenetres.filter((f) => f.indisponible || f.taches.length > 0)
  const vides = fenetres.filter((f) => !f.indisponible && f.taches.length === 0)
  const total = fenetres.reduce((s, f) => s + f.taches.length, 0)
  return (
    <section aria-labelledby="a-faire" className="space-y-4">
      <div>
        <h3 id="a-faire" className="text-xl font-bold tracking-tight">À faire{total > 0 && <span className="text-[#a84d16]"> · {total}</span>}</h3>
        <p className="text-sm text-muted-foreground">Ce que vos agents ont préparé et qui attend un geste de l’équipe. Cliquez sur une ligne pour ouvrir la fiche.</p>
      </div>
      {actives.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{actives.map((f) => <CarteFenetre key={f.cle} f={f} />)}</div>
      )}
      {vides.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[#f0ebe3] bg-white px-4 py-3 text-sm text-[#52514e]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#006300]"><CheckCircle2 className="h-4 w-4" aria-hidden />À jour</span>
          {vides.map((f) => (
            <Link key={f.cle} href={f.toutVoir.href} target={f.toutVoir.externe ? '_blank' : undefined} className="hover:text-[#a84d16] hover:underline">{f.titre}</Link>
          ))}
        </p>
      )}
    </section>
  )
}
