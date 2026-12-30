'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { BarChart, Briefcase, LayoutGrid, PlayCircle, Search, Wallet, X } from 'lucide-react'
import { CourseCard, LigneFormations, type CatalogFormation } from '@/components/home/CourseCatalog'
import { FiltreDeroulant, type OptionFiltre } from '@/components/concours/FiltreDeroulant'
import { SECTEURS } from '@/lib/secteurs'
import { etatPlaces, type PlacesParFormation } from '@/lib/formations/places'
import { LIBELLES_TYPE_FORMATION, normaliserTypeFormation, regrouperParType, TYPES_FORMATION } from '@/lib/formations/type-formation'
import { filtrerCatalogue, SANS_FILTRE, secteurDe, TRANCHES_PRIX, type FiltresCatalogue } from '@/lib/formations/catalogue'

/** Même forme que les cartes de l'accueil : une seule carte pour les deux pages. */
export type BrowserFormation = CatalogFormation

const ORDRE_SECTEURS = SECTEURS.map((s) => s.label)

/** Secteurs connus d'abord, dans leur ordre ; les autres ensuite, par ordre alphabétique. */
function comparerSecteurs(a: string, b: string) {
  const [ia, ib] = [a, b].map((s) => ORDRE_SECTEURS.indexOf(s)).map((i) => (i === -1 ? Infinity : i))
  return ia === ib ? a.localeCompare(b, 'fr') : ia - ib
}

/** Retire d'un menu les choix sans résultat, sauf celui en cours. */
const utiles = <V extends string>(options: OptionFiltre<V>[], choix: V | null) => options.filter((o) => o.compte > 0 || o.valeur === choix)

/**
 * Catalogue de /formations : recherche et filtres, puis une ligne par catégorie.
 * Dès qu'un filtre est actif, les résultats passent en grille : rien n'est caché sur le côté.
 */
export function FormationsBrowser({
  formations,
  places = {},
  initialQuery = '',
  initialSecteur,
}: {
  formations: BrowserFormation[]
  /** Places prises des formations à places limitées, par identifiant. */
  places?: PlacesParFormation
  /** Recherche pré-remplie (ex. depuis la page d'accueil : `?q=`). */
  initialQuery?: string
  /** Secteur pré-sélectionné (`?secteur=`), ignoré s'il n'existe pas dans le catalogue. */
  initialSecteur?: string
}) {
  const haut = useRef<HTMLDivElement>(null)
  const [filtres, setFiltres] = useState<FiltresCatalogue>(() => {
    const secteur = initialSecteur ? secteurDe({ categorie: initialSecteur }) : null
    return {
      ...SANS_FILTRE,
      q: initialQuery,
      secteur: secteur && formations.some((f) => secteurDe(f) === secteur) ? secteur : null,
    }
  })
  const changer = (c: Partial<FiltresCatalogue>) => setFiltres((f) => ({ ...f, ...c }))

  const resultats = useMemo(() => filtrerCatalogue(formations, filtres), [formations, filtres])
  const actif = filtres.q.trim() !== '' || Boolean(filtres.type || filtres.secteur || filtres.niveau || filtres.prix)

  // Le compte de chaque option tient compte des autres filtres, pas du sien.
  const sans = (nom: keyof FiltresCatalogue) => filtrerCatalogue(formations, { ...filtres, [nom]: null })
  const [pourType, pourSecteur, pourNiveau, pourPrix] = [sans('type'), sans('secteur'), sans('niveau'), sans('prix')]
  const secteurs = [...new Set(formations.map(secteurDe))].sort(comparerSecteurs)
  const niveaux = [...new Set(formations.flatMap((f) => (f.niveau ? [f.niveau] : [])))].sort((a, b) => a.localeCompare(b, 'fr'))
  const types = TYPES_FORMATION.filter((t) => formations.some((f) => normaliserTypeFormation(f.type_formation) === t))

  const n = resultats.length

  return (
    <div ref={haut} className="scroll-mt-20">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" aria-hidden />
        <input
          type="search"
          value={filtres.q}
          onChange={(e) => changer({ q: e.target.value })}
          autoComplete="off"
          aria-label="Rechercher une formation"
          placeholder="Rechercher : Excel, anglais, IA…"
          className="h-14 w-full rounded-2xl border border-[#e5dccf] bg-white pl-12 pr-12 text-base text-gray-900 shadow-sm outline-none placeholder:text-gray-500 focus-visible:border-[#b8541c] focus-visible:ring-4 focus-visible:ring-[#e97e42]/25 [&::-webkit-search-cancel-button]:hidden"
        />
        {filtres.q && (
          <button
            type="button"
            onClick={() => changer({ q: '' })}
            aria-label="Effacer la recherche"
            className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-gray-500 hover:text-gray-900"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
        <FiltreDeroulant
          nom="Catégorie"
          libelleTout="Toutes les catégories"
          libelleToutCourt="Toutes"
          compteTout={pourType.length}
          icone={LayoutGrid}
          options={utiles(types.map((t) => ({
            valeur: t,
            libelle: LIBELLES_TYPE_FORMATION[t],
            compte: pourType.filter((f) => normaliserTypeFormation(f.type_formation) === t).length,
          })), filtres.type)}
          valeur={filtres.type}
          onChange={(type) => changer({ type })}
          cote="start"
        />
        <FiltreDeroulant
          nom="Secteur"
          libelleTout="Tous les secteurs"
          libelleToutCourt="Tous"
          compteTout={pourSecteur.length}
          icone={Briefcase}
          options={utiles(secteurs.map((s) => ({ valeur: s, libelle: s, compte: pourSecteur.filter((f) => secteurDe(f) === s).length })), filtres.secteur)}
          valeur={filtres.secteur}
          onChange={(secteur) => changer({ secteur })}
          cote="end"
        />
        <FiltreDeroulant
          nom="Niveau"
          libelleTout="Tous les niveaux"
          libelleToutCourt="Tous"
          compteTout={pourNiveau.length}
          icone={BarChart}
          options={utiles(niveaux.map((v) => ({ valeur: v, libelle: v, compte: pourNiveau.filter((f) => f.niveau === v).length })), filtres.niveau)}
          valeur={filtres.niveau}
          onChange={(niveau) => changer({ niveau })}
          cote="start"
        />
        <FiltreDeroulant
          nom="Prix"
          libelleTout="Tous les prix"
          libelleToutCourt="Tous"
          compteTout={pourPrix.length}
          icone={Wallet}
          options={utiles(TRANCHES_PRIX.map((t) => ({ valeur: t.valeur, libelle: t.libelle, compte: pourPrix.filter((f) => t.test(f.prix_fcfa ?? 0)).length })), filtres.prix)}
          valeur={filtres.prix}
          onChange={(prix) => changer({ prix })}
          cote="end"
        />
      </div>

      <div className="mb-3 mt-1 flex min-h-11 items-center justify-between gap-3 text-sm">
        <p className="text-gray-600" aria-live="polite">
          {n} formation{n > 1 ? 's' : ''}
        </p>
        {actif && (
          <button
            type="button"
            onClick={() => setFiltres(SANS_FILTRE)}
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#a84d16] hover:underline"
          >
            <X className="h-4 w-4" aria-hidden /> Tout effacer
          </button>
        )}
      </div>

      {n === 0 ? (
        <div className="rounded-3xl border border-[#f0ebe3] bg-white px-6 py-14 text-center">
          <PlayCircle className="mx-auto mb-3 h-12 w-12 text-gray-300" aria-hidden />
          <p className="text-gray-600">Aucune formation ne correspond à ces critères.</p>
          <p className="mt-2 text-sm text-gray-600">
            Vous cherchez une formation IA pour votre métier ?{' '}
            <Link href="/#metiers" className="font-semibold text-[#a84d16] hover:underline">
              Voir la collection Upgrade Métier
            </Link>
          </p>
        </div>
      ) : actif ? (
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {resultats.map((f) => (
            <li key={f.id} className="flex min-w-0">
              <CourseCard f={f} places={etatPlaces(places[f.id]?.max, places[f.id]?.prises)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-8">
          {regrouperParType(resultats).map((g) => (
            <LigneFormations
              key={g.type}
              groupe={g}
              places={places}
              onToutVoir={
                g.items.length > 1
                  ? () => {
                      changer({ type: g.type })
                      haut.current?.scrollIntoView()
                    }
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
