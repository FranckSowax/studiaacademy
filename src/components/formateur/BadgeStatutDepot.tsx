import { LIBELLES_STATUT_DEPOT, type StatutDepot } from '@/lib/formateur/depots-regles'
import { cn } from '@/lib/utils'

const COULEURS: Record<StatutDepot, string> = {
  recu: 'bg-orange-100 text-orange-900',
  etude: 'bg-blue-100 text-blue-900',
  entretien: 'bg-violet-100 text-violet-900',
  accord_propose: 'bg-violet-100 text-violet-900',
  accord_accepte: 'bg-orange-100 text-orange-900',
  preparation: 'bg-blue-100 text-blue-900',
  relecture: 'bg-violet-100 text-violet-900',
  valide: 'bg-orange-100 text-orange-900',
  en_ligne: 'bg-emerald-100 text-emerald-900',
  refuse: 'bg-gray-100 text-gray-700',
  retire: 'bg-gray-100 text-gray-700',
}

/** Étape d'un dossier ; l'orange signale ce qui attend l'équipe. */
export function BadgeStatutDepot({ statut }: { statut: StatutDepot }) {
  return <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', COULEURS[statut])}>{LIBELLES_STATUT_DEPOT[statut]}</span>
}
