'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

/** Temps d'arrêt sur chaque date pendant le défilement automatique. */
const PAUSE_MS = 3500

const BOUTON =
  'flex h-11 w-11 items-center justify-center rounded-full border border-[#ece4d8] bg-white text-[#a84d16] transition-colors hover:border-[#e97e42] hover:bg-[#fff7ed]'

/**
 * Cadre de la frise : elle avance seule d'une date à la fois, revient au début, et se fait aussi glisser
 * au doigt ou avec les flèches. Le défilement automatique attend que la frise soit à l'écran, s'interrompt
 * au survol et au focus, et s'arrête dès que la personne fait défiler elle-même.
 */
export function DefilementFrise({ titre, children }: { titre: string; children: ReactNode }) {
  const cadre = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLOListElement>(null)
  const [auto, setAuto] = useState(false)
  const [deborde, setDeborde] = useState(false)

  const avancer = (sens: 1 | -1) => {
    const el = rail.current
    const etape = el?.firstElementChild
    if (!el || !etape) return
    const fin = el.scrollWidth - el.clientWidth
    const doux = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    if (sens === 1 && el.scrollLeft >= fin - 4) return el.scrollTo({ left: 0, behavior: doux })
    if (sens === -1 && el.scrollLeft <= 4) return el.scrollTo({ left: fin, behavior: doux })
    el.scrollBy({ left: sens * etape.getBoundingClientRect().width, behavior: doux })
  }

  useEffect(() => {
    const el = rail.current
    if (!el) return
    const mesurer = () => setDeborde(el.scrollWidth > el.clientWidth + 4)
    const taille = new ResizeObserver(mesurer)
    taille.observe(el)
    // WHY: pas de mouvement automatique pour qui a demandé moins d'animations.
    const demarrage = requestAnimationFrame(() => setAuto(!window.matchMedia('(prefers-reduced-motion: reduce)').matches))
    return () => {
      taille.disconnect()
      cancelAnimationFrame(demarrage)
    }
  }, [])

  useEffect(() => {
    const zone = cadre.current
    if (!zone || !auto || !deborde) return
    let visible = false
    const vue = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting), { threshold: 0.5 })
    vue.observe(zone)
    const minuterie = setInterval(() => {
      if (visible && !document.hidden && !zone.matches(':hover, :focus-within')) avancer(1)
    }, PAUSE_MS)
    return () => {
      vue.disconnect()
      clearInterval(minuterie)
    }
  }, [auto, deborde])

  const manuel = (sens: 1 | -1) => {
    setAuto(false)
    avancer(sens)
  }
  const arreter = () => setAuto(false)

  return (
    <div ref={cadre} className="frise mt-10 rounded-3xl border border-[#ece4d8] bg-white py-6 shadow-sm">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 px-5 md:px-8">
        <h3 className="font-heading text-lg font-extrabold">{titre}</h3>
        {deborde && (
          <div className="flex gap-2">
            <button type="button" className={BOUTON} onClick={() => setAuto(!auto)} aria-label={auto ? 'Arrêter le défilement' : 'Lancer le défilement'}>
              {auto ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
            </button>
            <button type="button" className={BOUTON} onClick={() => manuel(-1)} aria-label="Dates précédentes">
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <button type="button" className={BOUTON} onClick={() => manuel(1)} aria-label="Dates suivantes">
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}
      </div>
      <ol
        ref={rail}
        onTouchStart={arreter}
        onWheel={(e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && arreter()}
        className="scrollbar-hide mt-3 flex snap-x scroll-px-5 overflow-x-auto px-5 pb-2 md:scroll-px-8 md:px-8"
      >
        {children}
      </ol>
    </div>
  )
}
