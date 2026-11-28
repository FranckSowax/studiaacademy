'use client'

import { useState, useTransition } from 'react'
import { Loader2, ThumbsDown, ThumbsUp } from 'lucide-react'
import { voterSondage } from '@/lib/entreprise/bilan-public-actions'
import type { ResultatsSondage } from '@/lib/entreprise/sondage'

/**
 * Réponse d'un salarié à la présentation d'une formation : « intéressé »
 * ou « pas intéressé », puis les résultats du sondage, visibles de tous
 * sur ce même lien. Aucune identité n'est demandée ni affichée : seuls
 * des compteurs.
 */
export function SondageVote({
  jeton,
  dejaRepondu,
  resultatsInitiaux,
}: {
  jeton: string
  dejaRepondu: boolean
  resultatsInitiaux: ResultatsSondage
}) {
  const [enCours, demarrer] = useTransition()
  const [choix, setChoix] = useState<boolean | null>(null)
  const [etat, setEtat] = useState<'a_voter' | 'merci' | 'deja'>(dejaRepondu ? 'deja' : 'a_voter')
  const [resultats, setResultats] = useState(resultatsInitiaux)
  const [erreur, setErreur] = useState<string | null>(null)

  const voter = (interesse: boolean) => {
    setErreur(null)
    setChoix(interesse)
    demarrer(async () => {
      const r = await voterSondage(jeton, interesse)
      if (!r.ok) {
        setChoix(null)
        return setErreur(r.error)
      }
      setResultats(r.resultats)
      setEtat(r.deja ? 'deja' : 'merci')
    })
  }

  const total = resultats.interesses + resultats.pas_interesses
  const part = total > 0 ? Math.round((resultats.interesses / total) * 100) : 0

  return (
    <div className="space-y-6">
      {etat === 'a_voter' ? (
        <div>
          <p className="mb-3 text-center text-base font-semibold text-gray-900">Cette formation vous intéresse-t-elle ?</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={enCours}
              onClick={() => voter(true)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#e97e42] px-5 py-4 text-base font-semibold text-white transition-colors hover:bg-[#d56a2e] disabled:opacity-60"
            >
              {enCours && choix === true ? <Loader2 className="h-5 w-5 animate-spin" /> : <ThumbsUp className="h-5 w-5" />}
              Intéressé
            </button>
            <button
              type="button"
              disabled={enCours}
              onClick={() => voter(false)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-300 bg-white px-5 py-4 text-base font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-60"
            >
              {enCours && choix === false ? <Loader2 className="h-5 w-5 animate-spin" /> : <ThumbsDown className="h-5 w-5" />}
              Pas intéressé
            </button>
          </div>
          <p className="mt-3 text-center text-xs text-gray-500">Réponse anonyme, en un clic. Votre nom n’est pas demandé.</p>
          {erreur && <p role="alert" className="mt-3 text-center text-sm text-red-700">{erreur}</p>}
        </div>
      ) : (
        <div role="status" className="rounded-2xl border border-green-200 bg-green-50 p-5 text-center">
          <p className="font-semibold text-green-800">
            {etat === 'merci' ? 'Merci, votre réponse est enregistrée.' : 'Vous avez déjà répondu. Merci.'}
          </p>
          <p className="mt-1 text-sm text-green-700">Elle est anonyme : seul le nombre de réponses est affiché.</p>
        </div>
      )}

      <section aria-labelledby="sondage-resultats" className="rounded-2xl border bg-slate-50 p-5">
        <h2 id="sondage-resultats" className="text-sm font-semibold text-gray-900">Les réponses de l’équipe</h2>
        {total === 0 ? (
          <p className="mt-2 text-sm text-gray-600">Aucune réponse pour l’instant. Soyez la première personne à répondre.</p>
        ) : (
          <>
            <div
              className="mt-3 flex h-3 overflow-hidden rounded-full bg-gray-200"
              role="img"
              aria-label={`${resultats.interesses} intéressé${resultats.interesses > 1 ? 's' : ''} sur ${total} réponse${total > 1 ? 's' : ''}`}
            >
              <span className="block h-full bg-[#e97e42]" style={{ width: `${part}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-center">
              <div>
                <dd className="text-2xl font-bold tabular-nums text-[#a84d16]">{resultats.interesses}</dd>
                <dt className="text-xs text-gray-600">intéressé{resultats.interesses > 1 ? 's' : ''}</dt>
              </div>
              <div>
                <dd className="text-2xl font-bold tabular-nums text-gray-700">{resultats.pas_interesses}</dd>
                <dt className="text-xs text-gray-600">pas intéressé{resultats.pas_interesses > 1 ? 's' : ''}</dt>
              </div>
            </dl>
            <p className="mt-2 text-center text-xs text-gray-500">
              {total} réponse{total > 1 ? 's' : ''} au total.
            </p>
          </>
        )}
      </section>
    </div>
  )
}
