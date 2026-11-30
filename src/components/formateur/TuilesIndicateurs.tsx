import Link from 'next/link'
import { CalendarDays, CheckCircle, Smile, Target, Users, Zap } from 'lucide-react'
import { entier, noteSur, pct } from '@/lib/studia-live/suivi-regles'
import type { IndicateursFormateur } from '@/lib/formateur/sessions-regles'

/**
 * Rangée des six indicateurs du formateur. Une moyenne sans donnée affiche « — ».
 *
 * @example
 * <TuilesIndicateurs indicateurs={calculerIndicateurs(aVenir.length, animees)} />
 */
export function TuilesIndicateurs({ indicateurs }: { indicateurs: IndicateursFormateur }) {
  const tuiles = [
    { libelle: 'Sessions à venir', valeur: entier(indicateurs.aVenir), detail: 'qui vous sont attribuées', icone: CalendarDays, couleur: '#e97e42', href: '/professeur/sessions' },
    { libelle: 'Sessions animées', valeur: entier(indicateurs.animees), detail: 'clôturées', icone: CheckCircle, couleur: '#16a34a', href: '/professeur/sessions' },
    { libelle: 'Participations', valeur: entier(indicateurs.participants), detail: 'sur vos sessions clôturées', icone: Users, couleur: '#2563eb', href: '/professeur/participants' },
    { libelle: 'Satisfaction', valeur: noteSur(indicateurs.satisfaction, 5), detail: 'moyenne des participants', icone: Smile, couleur: '#db2777', href: '/professeur/sessions' },
    { libelle: 'Réussite', valeur: pct(indicateurs.reussite), detail: 'moyenne aux activités', icone: Target, couleur: '#7c3aed', href: '/professeur/sessions' },
    { libelle: 'Participation', valeur: pct(indicateurs.participation), detail: 'moyenne aux activités', icone: Zap, couleur: '#ca8a04', href: '/professeur/sessions' },
  ]
  return (
    <section aria-label="Vos indicateurs" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
      {tuiles.map((t) => (
        <Link
          key={t.libelle}
          href={t.href}
          className="group rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-3 transition-all hover:shadow-md hover:shadow-[#e97e42]/10 sm:rounded-3xl sm:p-4"
        >
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl sm:h-10 sm:w-10" style={{ backgroundColor: `${t.couleur}1a` }}>
            <t.icone className="h-5 w-5" style={{ color: t.couleur }} />
          </div>
          <p className="text-xl font-bold tabular-nums text-gray-900 group-hover:text-[#a84d16] sm:text-2xl">{t.valeur}</p>
          <p className="text-xs font-medium text-gray-700 sm:text-sm">{t.libelle}</p>
          <p className="mt-1 text-[11px] text-gray-500 sm:text-xs">{t.detail}</p>
        </Link>
      ))}
    </section>
  )
}
