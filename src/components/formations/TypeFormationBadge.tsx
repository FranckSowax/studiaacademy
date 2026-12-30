import { cn } from '@/lib/utils'
import {
  COULEURS_TYPE_FORMATION,
  LIBELLES_TYPE_FORMATION,
  normaliserTypeFormation,
  type TypeFormation,
} from '@/lib/formations/type-formation'

/** Libellé raccourci quand le nom complet cacherait trop la couverture. */
const LIBELLES_BADGE: Partial<Record<TypeFormation, string>> = { preparation_concours: 'Prépa concours' }

/**
 * Badge de catégorie posé sur la couverture d'une formation (accueil, catalogue en ligne, fiche).
 * Une valeur absente (migration non appliquée) s'affiche « Formations courtes ».
 *
 * @example
 * <TypeFormationBadge type={f.type_formation} className="absolute bottom-2 right-2" />
 */
export function TypeFormationBadge({ type, className }: { type: unknown; className?: string }) {
  const t = normaliserTypeFormation(type)
  return (
    <span
      className={cn('rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm', className)}
      style={{ backgroundColor: COULEURS_TYPE_FORMATION[t] }}
    >
      {LIBELLES_BADGE[t] ?? LIBELLES_TYPE_FORMATION[t]}
    </span>
  )
}
