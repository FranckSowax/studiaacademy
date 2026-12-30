import Link from 'next/link'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { ConcoursCard } from '@/components/concours/ConcoursCard'
import { FriseEcheances } from '@/components/concours/FriseEcheances'
import { type Concours, echeancesSurMois } from '@/lib/concours/regles'
import { concoursAccueil } from '@/lib/concours/galerie-prepas'

/** Promesse faite au visiteur : toute fiche publiée doit la respecter (nationalités et lieu précisés sur la fiche). */
const CRITERES_SELECTION = [
  'Inscription ou examen en ligne, ou sur place dans un centre agréé au Gabon.',
  'Ouverts aux Gabonais et, sauf mention contraire sur la fiche, aux étudiants de la CEMAC.',
]

/**
 * Accueil — la seule section concours : prochaines dates, puis une carte par fiche avec le prix de sa préparation.
 * Masquée s'il n'y a rien à montrer.
 */
export function ConcoursProchesSection({ concours, aujourdHui }: { concours: Concours[]; aujourdHui: string }) {
  const proches = concoursAccueil(concours, aujourdHui)
  if (!proches.length) return null

  return (
    <section id="concours" className="relative w-full scroll-mt-20 overflow-hidden bg-[#fbf8f3] py-14 text-gray-900 md:py-20">
      <div className="pointer-events-none absolute -left-40 top-10 h-[28rem] w-[28rem] rounded-full bg-[#e97e42]/10 blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h2 className="font-heading text-3xl font-extrabold leading-tight md:text-[2.6rem]">
              Prochains <span className="text-[#c4622a]">concours, bourses, stages, certifications et recrutements</span>
            </h2>
            <p className="mt-3 text-gray-600">
              Une préparation en ligne adaptée au temps qu’il vous reste, et une aide pour votre dossier d’inscription.
            </p>
            <p className="mt-4 font-semibold text-gray-900">Nous les sélectionnons selon deux critères :</p>
            <ul className="mt-2 space-y-2 text-gray-700">
              {CRITERES_SELECTION.map((critere) => (
                <li key={critere} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#b8541c]" aria-hidden />
                  <span>{critere}</span>
                </li>
              ))}
            </ul>
          </div>
          <Link
            href="/concours"
            className="inline-flex items-center gap-2 self-start rounded-full bg-[#b8541c] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#a84d16] md:self-auto"
          >
            Voir tous les concours
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <FriseEcheances echeances={echeancesSurMois(concours, aujourdHui)} />

        {/* Galerie horizontale, de la date la plus proche à la plus lointaine, puis les fiches sans date. */}
        <div className="-mx-4 mt-8 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8">
          {proches.map((c) => (
            <div key={c.id} className="w-[82%] shrink-0 snap-start sm:w-[45%] lg:w-[calc((100%-3rem)/4)]">
              <ConcoursCard c={c} aujourdHui={aujourdHui} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
