import Link from 'next/link'
import { ArrowRight, Trophy } from 'lucide-react'
import { ConcoursCard } from '@/components/concours/ConcoursCard'
import { aujourdhuiLibreville, CATEGORIES, INFOS_CATEGORIES, plusProches } from '@/lib/concours/regles'
import { lireConcoursPublies } from '@/lib/concours/service'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Accueil — les concours et certifications les plus proches (fiches publiées depuis /admin/concours).
 * WHY: section masquée s'il n'y a rien à montrer ou si la table manque, la page d'accueil ne casse pas.
 */
export async function ConcoursProchesSection() {
  let concours = null
  try {
    concours = await lireConcoursPublies(createAdminClient())
  } catch {
    return null
  }
  if (!concours?.length) return null
  const aujourdHui = aujourdhuiLibreville()
  const proches = plusProches(concours, aujourdHui, 4)
  if (!proches.length) return null

  return (
    <section id="concours" className="relative w-full scroll-mt-20 overflow-hidden bg-[#0f0d0b] py-20 text-white md:py-24">
      <div className="pointer-events-none absolute -left-40 top-10 h-[28rem] w-[28rem] rounded-full bg-[#e97e42]/20 blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-[#f3a268]">
              <Trophy className="h-4 w-4" aria-hidden />
              Concours · Certifications · Recrutements
            </p>
            <h2 className="mt-3 font-heading text-3xl font-extrabold leading-tight md:text-5xl">
              Votre prochain objectif, <span className="text-[#e97e42]">préparé en ligne</span>
            </h2>
            <p className="mt-4 text-white/70">
              Un concours, une certification et un recrutement ne se préparent pas de la même façon. Choisissez votre objectif : nous
              adaptons la préparation et vous aidons à constituer votre dossier.
            </p>
          </div>
          <Link
            href="/concours"
            className="inline-flex items-center gap-2 self-start rounded-full bg-[#e97e42] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#d56a2e] md:self-auto"
          >
            Tout le calendrier
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {CATEGORIES.map((k) => {
            const info = INFOS_CATEGORIES[k]
            return (
              <Link
                key={k}
                href={`/concours?type=${k}`}
                className="group rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition-colors hover:border-[#e97e42]/60"
              >
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${info.couleur}`}>{info.pluriel}</span>
                <span className="mt-3 block text-sm text-white/70">{info.definition}</span>
                <span className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-[#f3a268]">{info.offre}</span>
              </Link>
            )
          })}
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {proches.map((c) => (
            <ConcoursCard key={c.id} c={c} aujourdHui={aujourdHui} sombre />
          ))}
        </div>
      </div>
    </section>
  )
}
