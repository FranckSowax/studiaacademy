import { Download } from 'lucide-react'
import { CopierDemande } from '@/components/entreprise/CopierDemande'
import { grouperRessources, type Ressource } from '@/lib/entreprise/ressources-regles'

/** Ressources d'un espace, par rubrique : fiche, conseils, demandes à copier, exercices, documents. */
export function ListeRessources({ ressources, baseFichier }: { ressources: Ressource[]; baseFichier: string }) {
  const groupes = grouperRessources(ressources)
  if (groupes.length === 0) return <p className="text-sm text-gray-600">Les ressources arrivent bientôt.</p>
  return groupes.map((g) => (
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
  ))
}
