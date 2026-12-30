import { regrouperParType, TYPES_ACCUEIL } from '@/lib/formations/type-formation'
import type { HomeSlide } from './slides'

/** Nombre de cartes de formation sur l'accueil ; le reste est dans le catalogue. */
export const MAX_FORMATIONS_ACCUEIL = 6

type FormationAccueil = { slug: string; type_formation?: string | null; prix_fcfa: number }

/** Formations proposées sur l'accueil : ateliers, courtes et certifiantes (les préparations ont leur section). */
export function formationsAccueil<T extends FormationAccueil>(formations: readonly T[]): T[] {
  return regrouperParType(formations, { types: TYPES_ACCUEIL }).flatMap((g) => g.items)
}

/**
 * Choisit les cartes de l'accueil en prenant une formation de chaque catégorie à tour de rôle,
 * sans répéter celles déjà montrées « à la une ».
 *
 * @example
 * selectionAccueil(formations, slides).length // 6 au plus
 */
export function selectionAccueil<T extends FormationAccueil>(
  formations: readonly T[],
  slides: readonly Pick<HomeSlide, 'cta_href'>[] = [],
  max = MAX_FORMATIONS_ACCUEIL,
): T[] {
  const aLaUne = new Set(slides.map((s) => s.cta_href?.split(/[?#]/)[0]?.split('/').pop()).filter(Boolean))
  const files = regrouperParType(
    formations.filter((f) => !aLaUne.has(f.slug)),
    { types: TYPES_ACCUEIL },
  ).map((g) => g.items)
  const tours = Math.max(0, ...files.map((f) => f.length))
  return Array.from({ length: tours }, (_, i) => files.flatMap((f) => f.slice(i, i + 1)))
    .flat()
    .slice(0, max)
}

/**
 * Fourchette de prix en une ligne, pour la porte « Se former en ligne ».
 *
 * @example
 * resumePrix([{ prix_fcfa: 0 }, { prix_fcfa: 20000 }]) // { min: 20000, gratuites: 1 }
 */
export function resumePrix(formations: readonly Pick<FormationAccueil, 'prix_fcfa'>[]): { min: number | null; gratuites: number } {
  const payantes = formations.map((f) => f.prix_fcfa).filter((p) => p > 0)
  return { min: payantes.length ? Math.min(...payantes) : null, gratuites: formations.length - payantes.length }
}
