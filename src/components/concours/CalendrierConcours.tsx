'use client'

import { useMemo, useRef, useState } from 'react'
import { Globe2, LayoutGrid, Search, X } from 'lucide-react'
import { correspond, type FicheCalendrier, grouper, titreGroupe } from '@/lib/concours/calendrier'
import { lienWhatsApp } from '@/lib/formations-ia'
import {
  type Categorie,
  CATEGORIES,
  categorieDe,
  INFOS_CATEGORIES,
  LIBELLES_ZONES,
  statutAffiche,
  type Zone,
  ZONES,
} from '@/lib/concours/regles'
import { FiltreDeroulant } from './FiltreDeroulant'
import { LigneConcours } from './LigneConcours'

interface Props {
  /** Fiches déjà triées (trierCalendrier). */
  concours: FicheCalendrier[]
  aujourdHui: string
  zoneInitiale?: Zone | null
  categorieInitiale?: Categorie | null
}

/** Liste filtrable : recherche, concours / certifications / recrutements, zone géographique, sessions closes. */
export function CalendrierConcours({ concours, aujourdHui, zoneInitiale = null, categorieInitiale = null }: Props) {
  const [zone, setZone] = useState<Zone | null>(zoneInitiale)
  const [categorie, setCategorie] = useState<Categorie | null>(categorieInitiale)
  const [voirClos, setVoirClos] = useState(false)
  const [recherche, setRecherche] = useState('')

  const haut = useRef<HTMLDivElement>(null)

  const trouves = useMemo(() => concours.filter((c) => correspond(c, recherche)), [concours, recherche])

  // Chaque compteur tient compte de la recherche et de l'autre filtre : il annonce ce que le choix affichera vraiment.
  const { parCategorie, parZone, totalCategories, totalZones } = useMemo(() => {
    const visibles = trouves.filter((c) => voirClos || statutAffiche(c, aujourdHui) !== 'clos')
    const dansZone = visibles.filter((c) => !zone || c.zone === zone)
    const dansCategorie = visibles.filter((c) => !categorie || categorieDe(c.famille) === categorie)
    return {
      parCategorie: (k: Categorie) => dansZone.filter((c) => categorieDe(c.famille) === k).length,
      parZone: (z: Zone) => dansCategorie.filter((c) => c.zone === z).length,
      totalCategories: dansZone.length,
      totalZones: dansCategorie.length,
    }
  }, [trouves, aujourdHui, zone, categorie, voirClos])

  const groupes = useMemo(() => {
    const filtres = trouves.filter(
      (c) =>
        (!zone || c.zone === zone) &&
        (!categorie || categorieDe(c.famille) === categorie) &&
        (voirClos || statutAffiche(c, aujourdHui) !== 'clos'),
    )
    return grouper(filtres, aujourdHui)
  }, [trouves, zone, categorie, voirClos, aujourdHui])

  const total = groupes.reduce((n, [, liste]) => n + liste.length, 0)

  /** Applique un filtre, puis remonte au début de la liste si on l'avait déjà dépassé. */
  const filtrer = (appliquer: () => void) => {
    appliquer()
    if (haut.current && haut.current.getBoundingClientRect().top < 0) haut.current.scrollIntoView({ block: 'start' })
  }

  const filtresActifs = Boolean(zone || categorie || recherche.trim())
  const toutEffacer = () => {
    setZone(null)
    setCategorie(null)
    setRecherche('')
  }

  const puce = (actif: boolean) =>
    `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
      actif ? 'bg-[#0f0d0b] text-white' : 'bg-white text-gray-700 ring-1 ring-inset ring-[#e5dccf] hover:ring-[#e97e42]'
    }`

  return (
    <div>
      {/* Remonte sur le bandeau sombre : la recherche est la première chose à portée de main. */}
      <div role="search" className="relative -mt-7 mb-3 md:mb-6">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" aria-hidden />
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          onKeyDown={(e) => {
            // « Entrée » ferme le clavier du téléphone, qui cache la liste.
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Rechercher un concours, une certification ou un recrutement"
          placeholder="Rechercher : BEAC, TCF, ENA…"
          className="h-14 w-full rounded-2xl border border-[#e5dccf] bg-white pl-12 pr-12 text-base text-gray-900 shadow-lg shadow-black/10 outline-none placeholder:text-gray-500 focus-visible:border-[#b8541c] focus-visible:ring-4 focus-visible:ring-[#e97e42]/25 [&::-webkit-search-cancel-button]:hidden"
        />
        {recherche && (
          <button
            type="button"
            onClick={() => setRecherche('')}
            aria-label="Effacer la recherche"
            className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-gray-500 hover:text-gray-900"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>

      <div ref={haut} className="scroll-mt-16">
        {/* Mobile : deux menus sur une seule ligne, la liste garde l'écran. */}
        <div className="sticky top-16 z-20 -mx-4 flex gap-2 border-b border-[#ece4d8] bg-[#faf7f2]/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 md:hidden">
          <FiltreDeroulant
            nom="Type"
            libelleTout="Tous les types"
            libelleToutCourt="Tous"
            compteTout={totalCategories}
            icone={LayoutGrid}
            options={CATEGORIES.map((k) => ({ valeur: k, libelle: INFOS_CATEGORIES[k].pluriel, compte: parCategorie(k) }))}
            valeur={categorie}
            onChange={(v) => filtrer(() => setCategorie(v))}
            cote="start"
          />
          <FiltreDeroulant
            nom="Zone"
            libelleTout="Toutes les zones"
            libelleToutCourt="Toutes"
            compteTout={totalZones}
            icone={Globe2}
            options={ZONES.map((z) => ({ valeur: z, libelle: LIBELLES_ZONES[z], compte: parZone(z) }))}
            valeur={zone}
            onChange={(v) => filtrer(() => setZone(v))}
            cote="end"
          />
        </div>
        <div className="mb-3 mt-1 flex min-h-11 items-center justify-between gap-3 text-sm md:hidden">
          <p className="text-gray-600" aria-live="polite">
            <span className="font-semibold text-gray-900">{total}</span> résultat{total > 1 ? 's' : ''}
            {filtresActifs && (
              <button
                type="button"
                className="ml-2 py-2 font-semibold text-[#a84d16] underline underline-offset-4"
                onClick={toutEffacer}
              >
                Effacer
              </button>
            )}
          </p>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-gray-600">
            Sessions closes
            <input
              type="checkbox"
              role="switch"
              checked={voirClos}
              onChange={(e) => setVoirClos(e.target.checked)}
              className="peer sr-only"
            />
            <span
              className="relative h-6 w-10 rounded-full bg-[#d9cfc1] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-[#e97e42] peer-checked:after:translate-x-4 peer-focus-visible:ring-4 peer-focus-visible:ring-[#e97e42]/25"
              aria-hidden
            />
          </label>
        </div>

        <div className="sticky top-16 z-20 mb-8 hidden rounded-2xl border border-[#ece4d8] bg-[#faf7f2]/95 px-5 py-4 backdrop-blur md:block">
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer par catégorie">
            <button type="button" className={puce(categorie === null)} onClick={() => setCategorie(null)} aria-pressed={categorie === null}>
              Tout
            </button>
            {CATEGORIES.map((k) => (
              <button key={k} type="button" className={puce(categorie === k)} onClick={() => setCategorie(k)} aria-pressed={categorie === k}>
                {INFOS_CATEGORIES[k].pluriel}
                <span className="ml-1.5 text-xs opacity-80">{parCategorie(k)}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer par zone géographique">
            <button type="button" className={puce(zone === null)} onClick={() => setZone(null)} aria-pressed={zone === null}>
              Toutes les zones
            </button>
            {ZONES.map((z) => (
              <button key={z} type="button" className={puce(zone === z)} onClick={() => setZone(z)} aria-pressed={zone === z}>
                {LIBELLES_ZONES[z]}
                <span className="ml-1.5 text-xs opacity-80">{parZone(z)}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2 text-gray-600">
              <input type="checkbox" checked={voirClos} onChange={(e) => setVoirClos(e.target.checked)} className="accent-[#e97e42]" />
              Afficher les sessions closes
            </label>
            <p className="text-gray-600">
              <span className="font-semibold text-gray-900">{total}</span> résultat{total > 1 ? 's' : ''}
              {filtresActifs && (
                <button type="button" onClick={toutEffacer} className="ml-2 font-semibold text-[#a84d16] underline underline-offset-4">
                  Effacer
                </button>
              )}
            </p>
          </div>
        </div>

        {groupes.length === 0 ? (
          <div className="rounded-2xl border border-[#ece4d8] bg-white px-5 py-10 text-center">
            <p className="font-semibold text-gray-900">
              {recherche.trim() ? `Aucun résultat pour « ${recherche.trim()} »` : 'Rien ne correspond à ces filtres pour le moment'}
            </p>
            <p className="mt-1 text-sm text-gray-600">Dites-nous ce que vous cherchez, nous regardons si nous pouvons vous aider.</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <a
                href={lienWhatsApp(
                  recherche.trim() ? `Bonjour, je cherche : ${recherche.trim()}` : 'Bonjour, je cherche un concours, une certification ou un recrutement',
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center rounded-full bg-[#0b7a55] px-5 text-sm font-semibold text-white hover:bg-[#086044]"
              >
                Demander sur WhatsApp
              </a>
              <button type="button" onClick={toutEffacer} className="min-h-11 px-3 text-sm font-semibold text-[#a84d16] underline underline-offset-4">
                Tout afficher
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-8 md:space-y-10">
            {groupes.map(([cle, liste]) => (
              <section key={cle} aria-labelledby={`mois-${cle}`}>
                <h2 id={`mois-${cle}`} className="mb-3 flex items-center gap-3 font-heading text-lg md:text-xl font-extrabold text-gray-900">
                  <span className="h-2 w-2 rounded-full bg-[#e97e42]" aria-hidden />
                  {titreGroupe(cle)}
                  <span className="text-sm font-medium text-gray-500">{liste.length}</span>
                </h2>
                <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 lg:gap-3">
                  {liste.map((c) => (
                    <LigneConcours key={c.id} c={c} aujourdHui={aujourdHui} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
