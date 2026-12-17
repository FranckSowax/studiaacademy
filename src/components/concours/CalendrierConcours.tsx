'use client'

import { useMemo, useState } from 'react'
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

  const compteParCategorie = useMemo(() => {
    const m = new Map<Categorie, number>()
    for (const c of concours)
      if (statutAffiche(c, aujourdHui) !== 'clos') m.set(categorieDe(c.famille), (m.get(categorieDe(c.famille)) ?? 0) + 1)
    return m
  }, [concours, aujourdHui])

  const compteParZone = useMemo(() => {
    const m = new Map<Zone, number>()
    for (const c of concours) if (statutAffiche(c, aujourdHui) !== 'clos') m.set(c.zone, (m.get(c.zone) ?? 0) + 1)
    return m
  }, [concours, aujourdHui])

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

  const puce = (actif: boolean) =>
    `rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
      actif ? 'bg-[#0f0d0b] text-white' : 'bg-white text-gray-700 ring-1 ring-inset ring-[#e5dccf] hover:ring-[#e97e42]'
    }`

  return (
    <div>
      <div className="mb-6 grid gap-3 md:grid-cols-3" role="group" aria-label="Choisir une catégorie">
        {CATEGORIES.map((k) => {
          const info = INFOS_CATEGORIES[k]
          const actif = categorie === k
          return (
            <button
              key={k}
              type="button"
              onClick={() => setCategorie(actif ? null : k)}
              aria-pressed={actif}
              className={`rounded-2xl border p-5 text-left transition-all ${
                actif
                  ? 'border-[#e97e42] bg-white shadow-md ring-2 ring-[#e97e42]/30'
                  : 'border-[#ece4d8] bg-white hover:border-[#e97e42]/60'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${info.couleur}`}>{info.pluriel}</span>
                <span className="text-sm font-semibold text-gray-400">{compteParCategorie.get(k) ?? 0}</span>
              </span>
              <span className="mt-3 block text-sm text-gray-700">{info.definition}</span>
              <span className="mt-3 block text-sm font-semibold text-[#a84d16]">{info.offre}</span>
            </button>
          )
        })}
      </div>
      <div className="sticky top-16 z-20 -mx-4 mb-8 border-b border-[#ece4d8] bg-[#faf7f2]/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-5">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer par zone géographique">
          <button type="button" className={puce(zone === null)} onClick={() => setZone(null)} aria-pressed={zone === null}>
            Toutes les zones
          </button>
          {ZONES.map((z) => (
            <button key={z} type="button" className={puce(zone === z)} onClick={() => setZone(z)} aria-pressed={zone === z}>
              {LIBELLES_ZONES[z]}
              <span className="ml-1.5 text-xs opacity-60">{compteParZone.get(z) ?? 0}</span>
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
                <span className="text-sm font-medium text-gray-400">{liste.length}</span>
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
