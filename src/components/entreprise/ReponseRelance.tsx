'use client'

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { repondreRelance } from '@/lib/entreprise/relance-public-actions'
import { LIBELLE_REPONSE, REPONSES, type ReponseRelance as Reponse } from '@/lib/entreprise/relance-regles'

export interface ReponseInitiale {
  reponse: Reponse | null
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
}

/**
 * « Où en êtes-vous ? » : le participant choisit une réponse, la complète
 * s'il le veut, puis valide. Rien n'est enregistré avant la validation :
 * le lien de l'e-mail ne fait que présélectionner un bouton.
 */
export function ReponseRelance({ jeton, initiale, preselection }: { jeton: string; initiale: ReponseInitiale; preselection: Reponse | null }) {
  const [reponse, setReponse] = useState<Reponse | null>(initiale.reponse ?? preselection)
  const [tache, setTache] = useState(initiale.tache ?? '')
  const [avant, setAvant] = useState(initiale.temps_avant_min?.toString() ?? '')
  const [apres, setApres] = useState(initiale.temps_apres_min?.toString() ?? '')
  const [question, setQuestion] = useState(initiale.question_clinique ?? '')
  const [info, setInfo] = useState<{ ok: boolean; texte: string } | null>(null)
  const [enCours, demarrer] = useTransition()
  const champ = 'w-full rounded-lg border border-gray-300 px-3 py-2.5 text-[15px]'

  const valider = () =>
    demarrer(async () => {
      const r = await repondreRelance(jeton, { reponse, tache, temps_avant_min: avant, temps_apres_min: apres, question_clinique: question })
      setInfo(r.ok ? { ok: true, texte: 'Merci, votre réponse est enregistrée. Vous pouvez la modifier ici à tout moment.' } : { ok: false, texte: r.error })
    })

  return (
    <section aria-labelledby="ou-en-etes-vous" className="space-y-4 rounded-2xl border border-[#f3c9ab] bg-[#fff7ed] p-5">
      <h2 id="ou-en-etes-vous" className="text-lg font-bold text-gray-900">Où en êtes-vous ?</h2>
      <p className="text-sm text-gray-700">Avez-vous refait la tâche que vous aviez choisie à la fin de la formation ?</p>
      <div role="group" aria-label="Votre réponse" className="flex flex-wrap gap-2">
        {REPONSES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reponse === r}
            onClick={() => setReponse(r)}
            className={`min-h-[44px] rounded-full border px-4 text-sm font-semibold ${reponse === r ? 'border-[#a84d16] bg-[#a84d16] text-white' : 'border-gray-300 bg-white text-gray-800'}`}
          >
            {LIBELLE_REPONSE[r]}
          </button>
        ))}
      </div>

      {reponse === 'fait' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-gray-800 sm:col-span-2">
            Quelle tâche ? <span className="font-normal text-gray-500">(facultatif)</span>
            <input className={`mt-1 ${champ}`} value={tache} onChange={(e) => setTache(e.target.value)} maxLength={300} />
          </label>
          <label className="text-sm font-medium text-gray-800">
            Temps qu’il fallait avant, en minutes
            <input className={`mt-1 ${champ}`} inputMode="numeric" value={avant} onChange={(e) => setAvant(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-gray-800">
            Temps cette fois-ci, en minutes
            <input className={`mt-1 ${champ}`} inputMode="numeric" value={apres} onChange={(e) => setApres(e.target.value)} />
          </label>
        </div>
      )}
      {reponse === 'aide' && (
        <label className="block text-sm font-medium text-gray-800">
          Qu’est-ce qui vous bloque ? <span className="font-normal text-gray-500">(facultatif)</span>
          <textarea className={`mt-1 ${champ}`} rows={2} value={tache} onChange={(e) => setTache(e.target.value)} maxLength={300} />
        </label>
      )}

      <label className="block text-sm font-medium text-gray-800">
        Une question pour la séance de questions-réponses ? <span className="font-normal text-gray-500">(facultatif)</span>
        <textarea className={`mt-1 ${champ}`} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} />
      </label>

      <button
        type="button"
        disabled={!reponse || enCours}
        onClick={valider}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#e97e42] px-5 font-semibold text-white disabled:opacity-50"
      >
        {enCours && <Loader2 className="h-4 w-4 animate-spin" />}
        Envoyer ma réponse
      </button>
      {info && (
        <p role="status" className={`text-sm ${info.ok ? 'text-green-800' : 'text-red-700'}`}>{info.texte}</p>
      )}
    </section>
  )
}
