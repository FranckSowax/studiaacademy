import Link from 'next/link'
import { categorieDe, type Categorie, type Concours, LIBELLES_ECHEANCE, prochaineEcheance } from '@/lib/concours/regles'
import { BadgeCategorie, LogoInstitution } from './ConcoursCard'

/** Couleur de l'épingle, la même que le badge de la catégorie. */
const COULEUR_EPINGLE: Record<Categorie, string> = {
  concours: 'bg-[#e97e42]',
  certification: 'bg-sky-600',
  recrutement: 'bg-emerald-600',
}

const COLONNES = ['', 'md:grid-cols-1', 'md:grid-cols-2', 'md:grid-cols-3'] as const

const jourMois = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })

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
 * Mini frise des prochaines échéances : une épingle qui sautille sur chaque date.
 * Les étapes sont espacées régulièrement (pas à l'échelle), car des dates voisines se chevaucheraient.
 * Horizontale sur ordinateur, verticale sur mobile. Composant serveur : l'animation est en CSS (globals.css).
 */
export function FriseEcheances({ concours, aujourdHui }: { concours: Concours[]; aujourdHui: string }) {
  if (!concours.length) return null
  const n = Math.min(concours.length, 3)
  return (
    <div className="frise mt-10 rounded-3xl border border-[#ece4d8] bg-white px-5 py-6 shadow-sm md:px-8">
      <h3 className="font-heading text-lg font-extrabold">{n > 1 ? `Les ${n} prochaines dates à ne pas manquer` : 'La prochaine date à ne pas manquer'}</h3>
      <div className="relative mt-5">
        {/* Le fil : vertical sur mobile, horizontal à hauteur de la pointe des épingles ensuite. */}
        <span
          className="absolute bottom-2 left-[30px] top-4 w-1 rounded-full bg-gradient-to-b from-[#f3ede3] to-[#e97e42] md:bottom-auto md:left-0 md:right-0 md:top-[82px] md:h-1 md:w-auto md:bg-gradient-to-r"
          aria-hidden
        />
        <ol className={`relative grid gap-6 md:gap-8 ${COLONNES[n]}`}>
          {concours.slice(0, n).map((c) => {
            const e = prochaineEcheance(c, aujourdHui)
            if (!e.date || !e.quoi) return null
            return (
              <li key={c.id} className="frise-etape">
                <Link
                  href={`/concours/${c.slug}`}
                  className="group flex items-start gap-4 rounded-2xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-[#e97e42] md:flex-col md:items-start md:gap-3"
                >
                  <Epingle c={c} />
                  <span className="block min-w-0 flex-1 pt-2 md:pt-0">
                    <span className="flex flex-wrap items-baseline gap-x-3">
                      <time dateTime={e.date} className="font-heading text-2xl font-extrabold leading-tight">
                        {jourMois(e.date)}
                      </time>
                      <span className="text-sm font-bold tabular-nums text-[#c4622a]">{e.jours === 0 ? 'Aujourd’hui' : `J-${e.jours}`}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-gray-600">{LIBELLES_ECHEANCE[e.quoi]}</span>
                    <span className="mt-2 block">
                      <BadgeCategorie c={c} />
                    </span>
                    <span className="mt-1.5 line-clamp-2 font-semibold leading-snug group-hover:text-[#a84d16]">{c.intitule}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
