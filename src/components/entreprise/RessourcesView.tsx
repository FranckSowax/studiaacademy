import type { ReactNode } from 'react'
import { ListeRessources } from '@/components/entreprise/ListeRessources'
import type { EspacePublic } from '@/lib/entreprise/ressources-acces'

/**
 * Espace de ressources d'une formation, vu par un participant : la fiche,
 * les demandes à copier, les exercices et les documents. Lecture seule.
 *
 * `integre` : la vue est rendue dans une page qui a déjà son `<main>` (le
 * tableau de bord). Le conteneur devient alors un simple `<div>`, sans
 * pleine hauteur ni fond, pour ne pas imbriquer deux repères `main`.
 */
export function RessourcesView({
  espace, baseFichier, entete, integre = false,
}: {
  espace: EspacePublic
  baseFichier: string
  entete?: ReactNode
  integre?: boolean
}) {
  const Conteneur = integre ? 'div' : 'main'
  return (
    <Conteneur className={integre ? undefined : 'min-h-screen bg-slate-50 sm:py-8'}>
      <article
        className={`mx-auto max-w-2xl space-y-7 bg-white ${
          integre ? 'rounded-3xl border px-5 py-6 sm:px-9 sm:py-7' : 'px-6 py-7 sm:rounded-3xl sm:border sm:px-9'
        }`}
      >
        <header>
          <p className="text-sm font-semibold text-[#a84d16]">Studia Academy · vos ressources</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{espace.titre}</h1>
          {espace.introduction && <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-gray-700">{espace.introduction}</p>}
        </header>

        {entete}

        <ListeRessources ressources={espace.ressources} baseFichier={baseFichier} />

        <footer className="border-t pt-5 text-xs text-gray-500">
          Cette page est réservée aux participants de la formation.
        </footer>
      </article>
    </Conteneur>
  )
}
