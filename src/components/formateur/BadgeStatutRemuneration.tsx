import { cn } from '@/lib/utils'
import { LIBELLES_STATUT, type StatutRemuneration } from '@/lib/formateur/remuneration-regles'

const COULEURS: Record<StatutRemuneration, string> = {
  a_payer: 'bg-[#fff7ed] text-[#a84d16] border-[#f6d3b8]',
  paye: 'bg-green-50 text-green-800 border-green-200',
  annule: 'bg-gray-100 text-gray-600 border-gray-200',
}

/**
 * Statut d'une ligne de rémunération : « À payer », « Payé » ou « Annulé ».
 *
 * @example
 * <BadgeStatutRemuneration statut="paye" />
 */
export function BadgeStatutRemuneration({ statut }: { statut: StatutRemuneration }) {
  return (
    <span className={cn('inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold', COULEURS[statut])}>
      {LIBELLES_STATUT[statut]}
    </span>
  )
}
