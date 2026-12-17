import type { ReactNode } from 'react'
import { Download } from 'lucide-react'
import { CopierDemande } from '@/components/entreprise/CopierDemande'
import type { EspacePublic } from '@/lib/entreprise/ressources-acces'
import { grouperRessources } from '@/lib/entreprise/ressources-regles'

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
  const groupes = grouperRessources(espace.ressources)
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

        {groupes.length === 0 && <p className="text-sm text-gray-600">Les ressources arrivent bientôt.</p>}

        {groupes.map((g) => (
          <section key={g.groupe} aria-labelledby={`groupe-${g.groupe}`}>
            <h2 id={`groupe-${g.groupe}`} className="mb-3 text-lg font-bold text-gray-900">{g.libelle}</h2>
            <ul className="space-y-4">
              {g.ressources.map((r) => (
                <li key={r.id} className="space-y-2">
                  <h3 className="font-semibold text-gray-900">{r.titre}</h3>
                  {r.texte && <p className="whitespace-pre-wrap text-[15px] text-gray-700">{r.texte}</p>}
                  {r.demandes.map((d, i) => (
                    <CopierDemande key={`${i}-${d}`} texte={d} />
                  ))}
                  {r.fichier_chemin && (
                    <a
                      href={`${baseFichier}/${r.id}`}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-800 hover:border-[#e97e42]"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {r.fichier_nom ?? 'Télécharger'}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}

        <footer className="border-t pt-5 text-xs text-gray-500">
          Cette page est réservée aux participants de la formation. Vos réponses sont lues par l’équipe Studia Academy. Votre
          entreprise ne reçoit que des chiffres d’ensemble, jamais votre nom.
        </footer>
      </article>
    </Conteneur>
  )
}
