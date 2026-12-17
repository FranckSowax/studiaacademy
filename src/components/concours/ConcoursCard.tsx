import Link from 'next/link'
import { ArrowUpRight, CalendarClock, Globe2 } from 'lucide-react'
import {
  COULEURS_ZONES,
  type Concours,
  dateLongue,
  LIBELLES_ECHEANCE,
  LIBELLES_FAMILLES,
  LIBELLES_STATUTS,
  LIBELLES_ZONES,
  prochaineEcheance,
  statutAffiche,
  type Statut,
  type Zone,
} from '@/lib/concours/regles'

const TONS_STATUT: Record<Statut, string> = {
  ouvert: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  prevu: 'bg-orange-50 text-[#a84d16] ring-orange-200',
  a_confirmer: 'bg-gray-50 text-gray-600 ring-gray-200',
  clos: 'bg-red-50 text-red-600 ring-red-200',
  permanent: 'bg-sky-50 text-sky-700 ring-sky-200',
}

export function BadgeZone({ zone, className = '' }: { zone: Zone; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${COULEURS_ZONES[zone]} ${className}`}>
      <Globe2 className="h-3 w-3" aria-hidden />
      {LIBELLES_ZONES[zone]}
    </span>
  )
}

export function BadgeStatut({ statut }: { statut: Statut }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${TONS_STATUT[statut]}`}>
      {LIBELLES_STATUTS[statut]}
    </span>
  )
}

/** Compte à rebours compact : « J-29 », « Aujourd'hui ». */
export function Rebours({ jours }: { jours: number }) {
  return (
    <span className="font-heading text-2xl font-extrabold tabular-nums text-[#e97e42]">
      {jours === 0 ? 'Aujourd’hui' : `J-${jours}`}
    </span>
  )
}

/** Carte d'une fiche concours (calendrier et page d'accueil). */
export function ConcoursCard({ c, aujourdHui, sombre = false }: { c: Concours; aujourdHui: string; sombre?: boolean }) {
  const e = prochaineEcheance(c, aujourdHui)
  const statut = statutAffiche(c, aujourdHui)
  return (
    <Link
      href={`/concours/${c.slug}`}
      className={`group flex h-full flex-col rounded-2xl border p-5 transition-all hover:-translate-y-0.5 hover:shadow-lg ${
        sombre
          ? 'border-white/10 bg-white/[0.04] text-white hover:border-[#e97e42]/60'
          : 'border-[#ece4d8] bg-white hover:border-[#e97e42]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <BadgeZone zone={c.zone} />
        <span className={`text-[11px] font-semibold uppercase tracking-wider ${sombre ? 'text-white/50' : 'text-gray-400'}`}>
          {LIBELLES_FAMILLES[c.famille]}
        </span>
      </div>
      <h3 className="mt-3 font-heading text-lg font-extrabold leading-snug">{c.intitule}</h3>
      <p className={`mt-1 text-sm ${sombre ? 'text-white/60' : 'text-gray-500'}`}>{c.organisme}</p>

      <div className={`mt-auto flex items-end justify-between gap-3 border-t pt-4 ${sombre ? 'border-white/10' : 'border-[#f1ebe2]'} mt-5`}>
        <div className="min-w-0">
          {e.date && e.quoi ? (
            <>
              <p className={`flex items-center gap-1.5 text-xs ${sombre ? 'text-white/50' : 'text-gray-500'}`}>
                <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                {LIBELLES_ECHEANCE[e.quoi]}
              </p>
              <p className="mt-0.5 text-sm font-semibold">{dateLongue(e.date)}</p>
            </>
          ) : (
            <>
              <BadgeStatut statut={statut} />
              {c.dates_note && (
                <p className={`mt-1.5 line-clamp-2 text-xs ${sombre ? 'text-white/50' : 'text-gray-500'}`}>{c.dates_note}</p>
              )}
            </>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {e.jours !== null && <Rebours jours={e.jours} />}
          <ArrowUpRight className="h-5 w-5 text-[#e97e42] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
        </div>
      </div>
    </Link>
  )
}
