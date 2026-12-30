import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, MessageCircle } from 'lucide-react'
import { COLLECTION_METIER } from '@/components/formations/UpgradeMetierSticker'
import { SECTEURS } from '@/lib/secteurs'

const TUILE =
  'group flex h-full items-center gap-3 rounded-2xl border border-[#ece4d8] bg-white p-2.5 transition-colors hover:border-[#b8541c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e97e42] sm:p-3'

/**
 * Section d'accueil « une formation par métier » : la liste des métiers, chacun menant à sa page
 * (programme, outils et tarif y sont détaillés).
 */
export function MetiersIASection() {
  return (
    <section id="metiers" className="w-full scroll-mt-20 border-y border-[#f0ebe3] bg-[#fbf8f3] py-14 md:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-heading text-3xl font-extrabold text-gray-900 md:text-4xl">L&apos;IA pour votre métier</h2>
        <p className="mt-3 max-w-2xl text-gray-600">
          Collection {COLLECTION_METIER} : une formation par métier, à partir de situations réelles de votre travail.
        </p>

        <ul className="mt-7 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:gap-3 lg:grid-cols-3">
          {SECTEURS.map((s) => (
            <li key={s.slug}>
              <Link href={`/entreprise/secteur/${s.slug}`} className={TUILE}>
                <span className="relative hidden h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl sm:block" style={{ backgroundColor: s.couleur }}>
                  <Image src={s.cover} alt="" fill sizes="56px" className="object-cover" />
                </span>
                <span className="h-9 w-1 flex-shrink-0 rounded-full sm:hidden" style={{ backgroundColor: s.couleur }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block hyphens-auto break-words font-heading text-sm font-bold leading-snug text-gray-900 sm:text-base">{s.label}</span>
                  <span className="mt-0.5 hidden text-sm leading-snug text-gray-600 sm:block">{s.formation.titre}</span>
                </span>
                <ArrowRight className="hidden h-4 w-4 flex-shrink-0 text-[#b8541c] transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden />
              </Link>
            </li>
          ))}
          <li>
            <Link href="/contact" className={`${TUILE} border-dashed`}>
              <MessageCircle className="h-5 w-5 flex-shrink-0 text-[#b8541c] sm:mx-[18px]" aria-hidden />
              <span className="min-w-0 flex-1 font-heading text-sm font-bold leading-snug text-gray-900 sm:text-base">Un autre métier&nbsp;? Écrivez-nous</span>
            </Link>
          </li>
        </ul>
      </div>
    </section>
  )
}
