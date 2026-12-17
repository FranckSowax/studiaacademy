import Link from 'next/link'
import { ArrowRight, Trophy } from 'lucide-react'
import { ConcoursCard } from '@/components/concours/ConcoursCard'
import { aujourdhuiLibreville, plusProches } from '@/lib/concours/regles'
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
    <section id="concours" className="relative w-full scroll-mt-20 overflow-hidden bg-[#fbf8f3] py-20 text-gray-900 md:py-24">
      <div className="pointer-events-none absolute -left-40 top-10 h-[28rem] w-[28rem] rounded-full bg-[#e97e42]/10 blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-[#c4622a]">
              <Trophy className="h-4 w-4" aria-hidden />
              Concours · Certifications · Recrutements
            </p>
            <h2 className="mt-3 font-heading text-3xl font-extrabold leading-tight md:text-5xl">
              Préparez en ligne vos <span className="text-[#e97e42]">concours, certifications et recrutements</span>
            </h2>
            <p className="mt-4 text-gray-600">
              Studia Academy vous prépare en ligne aux concours, aux certifications professionnelles et aux entretiens de recrutement :
              leçons, exercices au niveau de l’épreuve et entraînements, adaptés au temps qu’il vous reste. Nous vous aidons aussi à
              constituer votre dossier d’inscription.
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

        {/* Smartphone : galerie horizontale à faire défiler ; dès sm : grille. */}
        <div className="scrollbar-hide -mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
          {proches.map((c) => (
            <div key={c.id} className="w-[82%] shrink-0 snap-start sm:w-auto">
              <ConcoursCard c={c} aujourdHui={aujourdHui} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
