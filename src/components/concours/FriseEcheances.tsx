import type { CSSProperties } from 'react'
import Link from 'next/link'
import { categorieDe, type Categorie, type Concours, type EcheanceDatee, jourMois, LIBELLES_ECHEANCE, libelleMois, MOIS_FRISE } from '@/lib/concours/regles'
import { BadgeCategorie, LogoInstitution } from './ConcoursCard'
import { DefilementFrise } from './DefilementFrise'

/** Couleur de l'épingle, la même que le badge de la catégorie. */
const COULEUR_EPINGLE: Record<Categorie, string> = {
  concours: 'bg-[#b8541c]',
  bourse: 'bg-fuchsia-700',
  stage: 'bg-indigo-700',
  certification: 'bg-sky-700',
  recrutement: 'bg-emerald-700',
}

/** Épingle dont la pointe se pose sur la date ; elle porte le logo de l'institution. */
function Epingle({ c }: { c: Concours }) {
  const couleur = COULEUR_EPINGLE[categorieDe(c.famille)]
  return (
    <span className="relative flex h-[92px] w-16 shrink-0 justify-center" aria-hidden>
      <span className={`frise-onde absolute bottom-0 h-4 w-4 rounded-full opacity-0 ${couleur}`} />
      <span className="frise-ombre absolute bottom-0.5 h-2.5 w-8 rounded-[50%] bg-[#0f0d0b] opacity-35 blur-[2px]" />
      <span className={`absolute bottom-0 h-4 w-4 rounded-full border-[3px] border-white shadow ${couleur}`} />
      <span className="frise-epingle absolute bottom-2 flex h-[77px] w-16 justify-center">
        <span className={`absolute top-0 h-16 w-16 rotate-45 rounded-full rounded-br-none shadow-lg ${couleur}`} />
        <span className="absolute left-[5px] top-[5px] flex h-[54px] w-[54px] items-center justify-center overflow-hidden rounded-full bg-white">
          <LogoInstitution c={c} />
        </span>
      </span>
    </span>
  )
}

/**
 * Frise des échéances des prochains mois (MOIS_FRISE) : une épingle qui sautille sur chaque date, à faire défiler
 * horizontalement sur tous les écrans. Les étapes sont espacées régulièrement (pas à l'échelle), car des
 * dates voisines se chevaucheraient ; le mois s'affiche au-dessus de sa première date.
 */
export function FriseEcheances({ echeances }: { echeances: EcheanceDatee<Concours>[] }) {
  if (!echeances.length) return null
  return (
    <DefilementFrise titre={`${echeances.length > 1 ? 'Les dates' : 'La date'} des ${MOIS_FRISE} prochains mois`}>
      {echeances.map(({ concours: c, date, quoi, jours }, i) => {
        const nouveauMois = date.slice(0, 7) !== echeances[i - 1]?.date.slice(0, 7)
        return (
          <li
            key={`${c.id}-${quoi}`}
            className="frise-etape relative w-52 shrink-0 snap-start pr-5 md:w-60"
            style={{ '--frise-retard': `${(i % 8) * 0.35}s` } as CSSProperties}
          >
            {/* Le fil, à hauteur de la pointe des épingles : chaque étape en porte un morceau. */}
            <span className="absolute left-0 right-0 top-[126px] h-1 bg-[#f0b48f]" aria-hidden />
            <p className="h-11 pt-1">
              {nouveauMois && (
                <span className="inline-block rounded-full bg-[#fff1e6] px-3 py-1 text-sm font-bold capitalize text-[#a84d16]">
                  {libelleMois(date.slice(0, 7))}
                </span>
              )}
            </p>
            <Link
              href={`/concours/${c.slug}`}
              className="group relative block rounded-2xl outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#e97e42]"
            >
              <Epingle c={c} />
              <span className="mt-3 flex flex-wrap items-baseline gap-x-3">
                <time dateTime={date} className="font-heading text-xl font-extrabold leading-tight">
                  {jourMois(date)}
                </time>
                <span className="text-sm font-bold tabular-nums text-[#a84d16]">{jours === 0 ? 'Aujourd’hui' : `J-${jours}`}</span>
              </span>
              <span className="mt-0.5 block text-sm text-gray-600">{LIBELLES_ECHEANCE[quoi]}</span>
              <span className="mt-2 block">
                <BadgeCategorie c={c} />
              </span>
              <span className="mt-1.5 line-clamp-2 font-semibold leading-snug group-hover:text-[#a84d16]">{c.intitule}</span>
            </Link>
          </li>
        )
      })}
    </DefilementFrise>
  )
}
