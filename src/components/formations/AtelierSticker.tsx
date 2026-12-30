/**
 * Sticker posé sur la couverture d'un atelier métier (une formation par secteur d'activité).
 * À placer dans un conteneur `relative` ; `className` règle sa position.
 */
export function AtelierSticker({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex -rotate-3 items-center rounded-lg bg-[#facc15] px-3 py-1 font-heading text-xs font-extrabold uppercase tracking-wider text-black shadow-lg ring-2 ring-white ${className}`}
    >
      Atelier
    </span>
  )
}
