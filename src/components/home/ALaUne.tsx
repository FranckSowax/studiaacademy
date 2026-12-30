import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { HomeSlide } from '@/lib/home/slides'

const CARTE =
  'group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-[#0f0d0b] text-white transition-shadow hover:shadow-[0_18px_40px_-18px_rgba(15,13,11,0.7)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e97e42]'

function Carte({ s }: { s: HomeSlide }) {
  const contenu = (
    <>
      <span className="block aspect-video w-full overflow-hidden bg-[radial-gradient(ellipse_at_75%_30%,#7a3a14_0%,#2a1a10_45%,#0f0d0b_80%)]">
        {s.image_url && (
          // eslint-disable-next-line @next/next/no-img-element -- URL libre saisie dans l'admin (hôte non connu de next/image)
          <img src={s.image_url} alt="" loading="lazy" className="h-full w-full object-cover object-[50%_30%]" />
        )}
      </span>
      <span className="flex flex-1 flex-col p-4">
        <span className="font-heading text-lg font-extrabold leading-snug">{s.titre}</span>
        {s.sous_titre && <span className="mt-1 line-clamp-2 text-sm text-[#f8b98a]">{s.sous_titre}</span>}
        {s.texte && <span className="mt-2 line-clamp-2 text-sm text-gray-300">{s.texte}</span>}
        {s.cta_href && (
          <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold">
            {s.cta_label || 'Découvrir'}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        )}
      </span>
    </>
  )
  if (!s.cta_href) return <div className={CARTE}>{contenu}</div>
  return s.cta_href.startsWith('/') ? (
    <Link href={s.cta_href} className={CARTE}>
      {contenu}
    </Link>
  ) : (
    <a href={s.cta_href} target="_blank" rel="noopener noreferrer" className={CARTE}>
      {contenu}
    </a>
  )
}

/**
 * Mises en avant composées dans /admin/accueil, en une rangée de cartes.
 * WHY: elles défilaient dans le titre de la page ; un visiteur ne savait plus ce que vend Studia Academy.
 *
 * @example
 * <ALaUne slides={slides} />
 */
export function ALaUne({ slides }: { slides: HomeSlide[] }) {
  if (!slides.length) return null
  return (
    <div className="mb-10">
      <h3 className="mb-3 font-heading text-xl font-bold text-gray-900">À la une</h3>
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 [scrollbar-width:thin] sm:mx-0 sm:scroll-px-0 sm:px-0">
        {slides.map((s) => (
          <li key={s.id} className="flex w-[80%] flex-shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)]">
            <Carte s={s} />
          </li>
        ))}
      </ul>
    </div>
  )
}
