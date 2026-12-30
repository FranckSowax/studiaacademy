'use client'

import { useMemo, useRef, useState } from 'react'
import { Globe2, LayoutGrid } from 'lucide-react'
import {
  type Categorie,
  CATEGORIES,
  categorieDe,
  cleMois,
  type Concours,
  INFOS_CATEGORIES,
  LIBELLES_ZONES,
  libelleMois,
  statutAffiche,
  type Zone,
  ZONES,
} from '@/lib/concours/regles'
import { ConcoursCard } from './ConcoursCard'
import { FiltreDeroulant } from './FiltreDeroulant'

interface Props {
  concours: Concours[]
  aujourdHui: string
  zoneInitiale?: Zone | null
  categorieInitiale?: Categorie | null
}

/** Calendrier filtrable : concours / certifications / recrutements, zone géographique, sessions closes. */
export function CalendrierConcours({ concours, aujourdHui, zoneInitiale = null, categorieInitiale = null }: Props) {
  const [zone, setZone] = useState<Zone | null>(zoneInitiale)
  const [categorie, setCategorie] = useState<Categorie | null>(categorieInitiale)
  const [voirClos, setVoirClos] = useState(false)

  const haut = useRef<HTMLDivElement>(null)

  // Chaque compteur tient compte de l'autre filtre : il annonce ce que le choix affichera vraiment.
  const { parCategorie, parZone, totalCategories, totalZones } = useMemo(() => {
    const visibles = concours.filter((c) => voirClos || statutAffiche(c, aujourdHui) !== 'clos')
    const dansZone = visibles.filter((c) => !zone || c.zone === zone)
    const dansCategorie = visibles.filter((c) => !categorie || categorieDe(c.famille) === categorie)
    return {
      parCategorie: (k: Categorie) => dansZone.filter((c) => categorieDe(c.famille) === k).length,
      parZone: (z: Zone) => dansCategorie.filter((c) => c.zone === z).length,
      totalCategories: dansZone.length,
      totalZones: dansCategorie.length,
    }
  }, [concours, aujourdHui, zone, categorie, voirClos])

  const groupes = useMemo(() => {
    const filtres = concours.filter(
      (c) =>
        (!zone || c.zone === zone) &&
        (!categorie || categorieDe(c.famille) === categorie) &&
        (voirClos || statutAffiche(c, aujourdHui) !== 'clos'),
    )
    const g = new Map<string, Concours[]>()
    for (const c of filtres) {
      const k = statutAffiche(c, aujourdHui) === 'clos' ? 'clos' : cleMois(c, aujourdHui)
      g.set(k, [...(g.get(k) ?? []), c])
    }
    return [...g.entries()]
  }, [concours, zone, categorie, voirClos, aujourdHui])

  const total = groupes.reduce((n, [, liste]) => n + liste.length, 0)

  /** Applique un filtre, puis remonte au début de la liste si on l'avait déjà dépassé. */
  const filtrer = (appliquer: () => void) => {
    appliquer()
    if (haut.current && haut.current.getBoundingClientRect().top < 0) haut.current.scrollIntoView({ block: 'start' })
  }

  const puce = (actif: boolean) =>
    `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
      actif ? 'bg-[#0f0d0b] text-white' : 'bg-white text-gray-700 ring-1 ring-inset ring-[#e5dccf] hover:ring-[#e97e42]'
    }`

  return (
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
      <div className="mb-6 mt-2 flex min-h-11 items-center justify-between gap-3 text-sm md:hidden">
        <p className="text-gray-600" aria-live="polite">
          <span className="font-semibold text-gray-900">{total}</span> résultat{total > 1 ? 's' : ''}
          {(zone || categorie) && (
            <button
              type="button"
              className="ml-2 py-2 font-semibold text-[#a84d16] underline underline-offset-4"
              onClick={() => {
                setZone(null)
                setCategorie(null)
              }}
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
        </div>
      </div>

      {groupes.length === 0 ? (
        <p className="rounded-2xl border border-[#ece4d8] bg-white p-10 text-center text-gray-500">
          Rien ne correspond à ces filtres pour le moment.
        </p>
      ) : (
        <div className="space-y-12">
          {groupes.map(([cle, liste]) => (
            <section key={cle} aria-labelledby={`mois-${cle}`}>
              <h2 id={`mois-${cle}`} className="mb-4 flex items-center gap-3 font-heading text-xl font-extrabold text-gray-900">
                <span className="h-2 w-2 rounded-full bg-[#e97e42]" aria-hidden />
                {cle === 'clos' ? 'Sessions closes' : libelleMois(cle)}
                <span className="text-sm font-medium text-gray-500">{liste.length}</span>
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {liste.map((c) => (
                  <ConcoursCard key={c.id} c={c} aujourdHui={aujourdHui} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
