import Link from 'next/link'
import { cn } from '@/lib/utils'

const ONGLETS = [
  { cle: 'depots', href: '/admin/formateurs/depots', label: 'Formations proposées' },
  { cle: 'formateurs', href: '/admin/formateurs', label: 'Formateurs' },
  { cle: 'essais', href: '/admin/formateurs/essais', label: 'Essais' },
  { cle: 'conditions', href: '/admin/formateurs/conditions', label: 'Conditions' },
] as const

/**
 * Navigation entre les écrans « Formateurs » de l'Admin.
 *
 * @example
 * <FormateursOnglets actif="depots" aTraiter={2} />
 */
export function FormateursOnglets({ actif, aTraiter = 0 }: { actif: (typeof ONGLETS)[number]['cle']; aTraiter?: number }) {
  return (
    <nav aria-label="Formateurs" className="flex gap-1 overflow-x-auto border-b">
      {ONGLETS.map((o) => (
        <Link
          key={o.cle}
          href={o.href}
          aria-current={o.cle === actif ? 'page' : undefined}
          className={cn(
            '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium',
            o.cle === actif ? 'border-[#e97e42] text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-900',
          )}
        >
          {o.label}
          {o.cle === 'depots' && aTraiter > 0 && (
            <span className="ml-2 rounded-full bg-[#a84d16] px-2 py-0.5 text-xs font-semibold text-white">
              {aTraiter}
              <span className="sr-only"> à traiter</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  )
}
