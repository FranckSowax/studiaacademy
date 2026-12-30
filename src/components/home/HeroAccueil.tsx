import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, CalendarDays, GraduationCap, MonitorPlay, Users } from 'lucide-react'

export interface PorteAccueil {
  titre: string
  info: string
  href: string
}

const ICONES = [GraduationCap, MonitorPlay, Users]

/**
 * Haut de la page d'accueil : l'offre en une phrase fixe, puis trois choix.
 *
 * @example
 * <HeroAccueil portes={portes} evenement={null} />
 */
export function HeroAccueil({
  portes,
  evenement,
}: {
  portes: PorteAccueil[]
  /** Prochain rendez-vous en salle ; absent tant qu'aucune date n'est publiée. */
  evenement: { titre: string; date: string } | null
}) {
  return (
    <section className="relative w-full overflow-hidden bg-[#0f0d0b] text-white">
      <Image src="/hero-studia-poster.jpg" alt="" fill priority sizes="100vw" className="object-cover object-[62%_50%]" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0f0d0b] via-[#0f0d0b]/75 to-[#0f0d0b]/35" aria-hidden />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0f0d0b] via-[#0f0d0b]/25 to-[#0f0d0b]/50" aria-hidden />

      <div className="relative mx-auto w-full max-w-7xl px-4 pb-10 pt-24 sm:px-6 md:pb-14 md:pt-36 lg:px-8">
        <h1 className="max-w-3xl font-heading text-[2rem] font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
          Formez-vous à l&apos;IA, <span className="text-[#f3a268]">préparez vos concours</span>
        </h1>
        <p className="mt-4 max-w-xl text-base text-gray-200 sm:text-lg">
          Des cours en ligne à suivre sur téléphone ou ordinateur, et des formations en salle à Libreville.
        </p>

        <h2 className="mt-7 font-heading text-lg font-bold md:mt-12">Que voulez-vous faire ?</h2>
        <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3 lg:gap-4">
          {portes.map((p, i) => {
            const Icone = ICONES[i] ?? ArrowRight
            return (
              <li key={p.titre}>
                <Link
                  href={p.href}
                  className="group flex h-full items-center gap-3.5 rounded-2xl bg-white p-3.5 text-gray-900 transition-shadow hover:shadow-[0_18px_45px_-18px_rgba(233,126,66,0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3a268] md:p-5"
                >
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-[#fff1e7] text-[#b8541c]">
                    <Icone className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-heading text-base font-extrabold leading-tight sm:text-lg">{p.titre}</span>
                    <span className="mt-0.5 block text-sm font-semibold text-[#a84d16]">{p.info}</span>
                  </span>
                  <ArrowRight className="h-5 w-5 flex-shrink-0 text-[#b8541c] transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>

        {evenement && (
          <a href="#evenements" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm text-gray-200 underline-offset-4 hover:underline">
            <CalendarDays className="h-4 w-4 flex-shrink-0 text-[#f3a268]" aria-hidden />
            <span>
              <strong className="text-white">{evenement.date}, en salle :</strong> {evenement.titre}
            </span>
          </a>
        )}
      </div>
    </section>
  )
}
