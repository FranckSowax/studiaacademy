'use client'

import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, ArrowUpRight, BarChart, Clock, PlayCircle } from 'lucide-react'
import { formatNumber } from '@/lib/utils'
import { PlacesLimiteesBandeau } from '@/components/formations/PlacesLimiteesBandeau'
import { TypeFormationBadge } from '@/components/formations/TypeFormationBadge'
import { etatPlaces, type EtatPlaces, type PlacesParFormation } from '@/lib/formations/places'
import { regrouperParType, type GroupeTypeFormation, type TypeFormation } from '@/lib/formations/type-formation'

export interface CatalogFormation {
  id: string
  slug: string
  titre: string
  sous_titre: string | null
  /** Thématique (texte libre). */
  categorie: string | null
  /** Catégorie affichée en badge (enum `formation_type`). */
  type_formation?: string | null
  niveau: string | null
  duree_estimee: string | null
  prix_fcfa: number
  cover_image: string | null
}

/**
 * Carte d'une formation en ligne : la même sur l'accueil et sur /formations/en-ligne.
 *
 * @example
 * <CourseCard f={formation} places={etatPlaces(max, prises)} />
 */
export function CourseCard({ f, places }: { f: CatalogFormation; places: EtatPlaces | null }) {
  return (
    <Link
      href={`/formations/en-ligne/${f.slug}`}
      className="group flex w-full flex-col overflow-hidden rounded-2xl border border-[#ece4d8] bg-white transition-all duration-300 hover:-translate-y-1 hover:border-[#e97e42]/50 hover:shadow-[0_18px_40px_-18px_rgba(168,77,22,0.45)]"
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-[#fbe6d6] to-[#f3ede3]">
        {f.cover_image ? (
          <Image
            src={f.cover_image}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <PlayCircle className="h-12 w-12 text-[#e97e42]/50" />
          </div>
        )}
        <TypeFormationBadge type={f.type_formation} className="absolute left-3 top-3" />
        <PlacesLimiteesBandeau etat={places} />
        <span className={`absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#e97e42] opacity-0 shadow-lg transition-opacity duration-300 group-hover:opacity-100 ${places ? 'bottom-10' : 'bottom-3'}`}>
          <PlayCircle className="h-5 w-5" />
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        {f.categorie && (
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#a84d16]">{f.categorie}</p>
        )}
        <h3 className="font-heading text-[15px] font-bold leading-snug text-gray-900 line-clamp-2 group-hover:text-[#a84d16]">
          {f.titre}
        </h3>
        {f.sous_titre && (
          <p className="mt-1.5 text-sm leading-relaxed text-gray-500 line-clamp-2">{f.sous_titre}</p>
        )}

        <div className="mt-3 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
          {f.niveau && (
            <span className="inline-flex items-center gap-1">
              <BarChart className="h-3.5 w-3.5" />
              {f.niveau}
            </span>
          )}
          {f.duree_estimee && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {f.duree_estimee}
            </span>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between border-t border-[#f3ede3] pt-3">
          <span className="font-heading text-base font-extrabold text-gray-900">
            {f.prix_fcfa > 0 ? (
              <>
                {formatNumber(f.prix_fcfa)} <span className="text-xs font-semibold text-gray-500">FCFA</span>
              </>
            ) : (
              <span className="text-emerald-600">Gratuit</span>
            )}
          </span>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#a84d16]">
            Voir
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  )
}

/** Ancre d'une ligne de catégorie sur /formations/en-ligne. */
export const ancreTypeFormation = (type: TypeFormation) => `categorie-${type}`

/**
 * Une ligne de formations d'une même catégorie : titre, lien « Tout voir »,
 * cartes en défilement horizontal (quatre visibles sur grand écran).
 *
 * @example
 * <LigneFormations groupe={groupe} places={places} toutVoir="/formations/en-ligne" />
 */
export function LigneFormations({
  groupe,
  places = {},
  toutVoir,
}: {
  groupe: GroupeTypeFormation<CatalogFormation>
  places?: PlacesParFormation
  /** Lien « Tout voir » ; absent sur la page du catalogue elle-même. */
  toutVoir?: string
}) {
  const n = groupe.items.length
  return (
    <section id={ancreTypeFormation(groupe.type)} aria-labelledby={`titre-${groupe.type}`} className="scroll-mt-24">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 id={`titre-${groupe.type}`} className="min-w-0 break-words font-heading text-xl font-bold text-gray-900 md:text-2xl">
          {groupe.libelle}
          <span className="ml-2 whitespace-nowrap align-middle text-sm font-medium text-gray-500">
            {n} formation{n > 1 ? 's' : ''}
          </span>
        </h3>
        {toutVoir && (
          <Link
            href={toutVoir}
            className="inline-flex flex-shrink-0 items-center gap-1 text-sm font-semibold text-[#a84d16] hover:underline"
          >
            Tout voir <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
      <ul className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-6 pt-2 [scrollbar-width:thin] sm:mx-0 sm:px-0">
        {groupe.items.map((f) => (
          <li
            key={f.id}
            className="flex w-[80%] flex-shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3.75rem)/4)]"
          >
            <div className="flex w-full">
              <CourseCard f={f} places={etatPlaces(places[f.id]?.max, places[f.id]?.prises)} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Formations en ligne de la page d'accueil : une ligne par catégorie demandée
 * (Ateliers & Masterclass, Formations courtes, Formations certifiantes).
 * Les catégories sans formation publiée ne s'affichent pas.
 */
export function CourseCatalog({
  formations,
  types,
  places = {},
}: {
  formations: CatalogFormation[]
  types: readonly TypeFormation[]
  /** Places prises des formations à places limitées, par identifiant. */
  places?: PlacesParFormation
}) {
  const groupes = regrouperParType(formations, { types })

  if (groupes.length === 0) {
    return (
      <p className="rounded-3xl border border-[#ece4d8] bg-[#fbf8f3] py-10 text-center text-gray-500">
        Découvrez toutes nos formations dans{' '}
        <Link href="/formations/en-ligne" className="font-semibold text-[#a84d16] hover:underline">
          le catalogue en ligne
        </Link>
        .
      </p>
    )
  }

  return (
    <div className="space-y-12">
      {groupes.map((g) => (
        <LigneFormations
          key={g.type}
          groupe={g}
          places={places}
          toutVoir={`/formations/en-ligne#${ancreTypeFormation(g.type)}`}
        />
      ))}
    </div>
  )
}
