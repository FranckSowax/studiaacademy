'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { nombre } from '@/components/diagnostic-ia/BarresComptees'
import { Button } from '@/components/ui/button'
import { supprimerReponse } from '@/lib/diagnostic-ia/admin-actions'
import type { ReponseResumee } from '@/lib/diagnostic-ia/synthese-lecture'

interface Props {
  diagnosticId: string
  /** Réponses résumées sur le serveur : ni contenu brut, ni identifiant de navigateur. */
  reponses: ReponseResumee[]
}

const COLONNE = 'px-2 py-2 font-semibold'
const CELLULE = 'px-2 py-2 align-top'
const SUPPRESSION_IMPOSSIBLE = 'Suppression impossible pour le moment. Réessayez.'

/**
 * Liste des réponses d'un diagnostic, avec la suppression d'un doublon ou d'un essai.
 * WHY: fonctions et tâches libres sont des textes saisis par les employés ; ils ne passent que
 * par JSX, qui les échappe.
 *
 * @example
 * <DiagnosticReponses diagnosticId={diagnostic.id} reponses={tableau.reponses} />
 */
export function DiagnosticReponses({ diagnosticId, reponses }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [enCours, setEnCours] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const supprimer = (reponseId: string) => {
    if (!window.confirm('Supprimer cette réponse ? Cette action est définitive.')) return
    setErreur(null)
    setEnCours(reponseId)
    startTransition(async () => {
      try {
        const r = await supprimerReponse(diagnosticId, reponseId)
        if (r.ok) router.refresh()
        else setErreur(r.error)
      } catch {
        setErreur(SUPPRESSION_IMPOSSIBLE)
      }
    })
  }

  return (
    <section aria-labelledby="reponses-titre" className="rounded-2xl border border-[#f0ebe3] bg-white p-4 sm:p-5">
      <h2 id="reponses-titre" className="font-heading text-base font-bold text-[#141828]">Réponses reçues ({reponses.length})</h2>
      {erreur && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erreur}</p>}
      {reponses.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Aucune réponse reçue pour le moment.</p>
      ) : (
        <div
          role="region"
          aria-label="Tableau des réponses"
          tabIndex={0}
          className="mt-3 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141828]"
        >
          <table className="w-full min-w-[820px] text-left text-sm">
            <caption className="sr-only">Réponses reçues, de la plus ancienne à la plus récente</caption>
            <thead>
              <tr className="text-gray-600">
                <th scope="col" className="py-2 pr-2 font-semibold">Reçue le</th>
                <th scope="col" className={COLONNE}>Département</th>
                <th scope="col" className={COLONNE}>Fonction</th>
                <th scope="col" className={`${COLONNE} text-right`}>Heures</th>
                <th scope="col" className={COLONNE}>Tâches</th>
                <th scope="col" className={COLONNE}>Incohérente</th>
                <th scope="col" className={`${COLONNE} text-right`}>Envois</th>
                <th scope="col" className={COLONNE}><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {reponses.map((r) => (
                <tr key={r.id} className={`border-t border-[#f0ebe3] ${r.incoherente ? 'bg-amber-50' : ''}`}>
                  <th scope="row" className="whitespace-nowrap py-2 pr-2 align-top font-medium text-gray-900">{r.recueLe}</th>
                  <td className={CELLULE}>{r.departement}</td>
                  <td className={CELLULE}>{r.fonction}</td>
                  <td className={`${CELLULE} whitespace-nowrap text-right font-semibold tabular-nums`}>{nombre(r.heures)}</td>
                  <td className={CELLULE}>
                    <ul className="space-y-0.5">{r.taches.map((t, i) => <li key={i}>{t}</li>)}</ul>
                  </td>
                  <td className={`${CELLULE} ${r.incoherente ? 'font-semibold text-amber-950' : 'text-gray-600'}`}>{r.incoherente ? 'Oui' : 'Non'}</td>
                  <td className={`${CELLULE} text-right tabular-nums`}>{r.envois}</td>
                  <td className={`${CELLULE} text-right`}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => supprimer(r.id)}
                      aria-label={`Supprimer la réponse du ${r.recueLe}, ${r.fonction}`}
                      className="min-h-9 rounded-xl border-red-200 text-red-700"
                    >
                      {pending && enCours === r.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                      Supprimer
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
