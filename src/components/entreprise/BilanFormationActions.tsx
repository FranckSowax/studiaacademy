'use client'

import { useState, useTransition } from 'react'
import { Check, Copy, Loader2, Users, X } from 'lucide-react'
import { deciderFormationClient, ouvrirSondageClient } from '@/lib/entreprise/bilan-public-actions'
import { phraseResultats, type DecisionClient, type ResultatsSondage } from '@/lib/entreprise/sondage'

type Demande = 'retenir' | 'ecarter' | 'sonder'

const LIBELLES: Record<Demande, string> = { retenir: 'Retenir', ecarter: 'Écarter', sonder: 'Sonder l’équipe' }
const BOUTON = 'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60'

/**
 * Boutons de la direction sous une formation de son bilan : la retenir,
 * l'écarter, ou sonder ses équipes. Venue d'un bouton de l'e-mail, la
 * demande est seulement proposée : c'est le clic ici qui l'enregistre.
 */
export function BilanFormationActions({
  jeton,
  index,
  titre,
  decisionInitiale,
  sondageInitial,
  resultats,
  demande,
  origine,
}: {
  /** Adresse du site (« https://www.studia.academy »), pour composer le lien du sondage. */
  origine: string
  /** Jeton du lien du bilan. */
  jeton: string
  /** Position de la formation dans le bilan. */
  index: number
  titre: string
  decisionInitiale: DecisionClient | null
  /** Jeton du sondage déjà ouvert, ou null. */
  sondageInitial: string | null
  resultats: ResultatsSondage
  /** Bouton cliqué dans l'e-mail pour cette formation, à confirmer. */
  demande: Demande | null
}) {
  const [enCours, demarrer] = useTransition()
  const [action, setAction] = useState<Demande | null>(null)
  const [decision, setDecision] = useState<DecisionClient | null>(decisionInitiale)
  const [sondage, setSondage] = useState<string | null>(sondageInitial)
  const [aConfirmer, setAConfirmer] = useState<Demande | null>(demande)
  const [erreur, setErreur] = useState<string | null>(null)
  const [copie, setCopie] = useState(false)

  const lienSondage = sondage ? `${origine}/sondage/${sondage}` : null

  const lancer = (quoi: Demande) => {
    setErreur(null)
    setAConfirmer(null)
    setAction(quoi)
    demarrer(async () => {
      if (quoi === 'sonder') {
        const r = await ouvrirSondageClient(jeton, index)
        if (r.ok) setSondage(r.sondage)
        else setErreur(r.error)
      } else {
        const voulue: DecisionClient = quoi === 'retenir' ? 'retenue' : 'ecartee'
        // Recliquer sur le choix déjà fait le retire.
        const r = await deciderFormationClient(jeton, index, decision === voulue ? null : voulue)
        if (r.ok) setDecision(r.decision)
        else setErreur(r.error)
      }
      setAction(null)
    })
  }

  const copier = async () => {
    if (!lienSondage) return
    try {
      await navigator.clipboard.writeText(lienSondage)
      setCopie(true)
    } catch {
      setErreur('Copie impossible : sélectionnez le lien à la main.')
    }
  }

  const chargement = (quoi: Demande, icone: React.ReactNode) => (action === quoi ? <Loader2 className="h-4 w-4 animate-spin" /> : icone)

  return (
    <div className="mt-3 border-t pt-3 print:hidden">
      {aConfirmer && (
        <div role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#fed7aa] bg-[#fff7ed] p-3 text-sm text-[#a84d16]">
          <span className="min-w-0 flex-1">
            Vous avez choisi « {LIBELLES[aConfirmer]} » pour « {titre} ». Confirmez pour l’enregistrer.
          </span>
          <button
            type="button"
            disabled={enCours}
            onClick={() => lancer(aConfirmer)}
            className={`${BOUTON} border-[#e97e42] bg-[#e97e42] text-white hover:bg-[#d56a2e]`}
          >
            Confirmer
          </button>
          <button type="button" disabled={enCours} onClick={() => setAConfirmer(null)} className={`${BOUTON} border-transparent text-[#a84d16]`}>
            Annuler
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={decision === 'retenue'}
          disabled={enCours}
          onClick={() => lancer('retenir')}
          className={`${BOUTON} ${decision === 'retenue' ? 'border-green-600 bg-green-600 text-white' : 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'}`}
        >
          {chargement('retenir', <Check className="h-4 w-4" />)}
          {decision === 'retenue' ? 'Retenue' : 'Retenir'}
        </button>
        <button
          type="button"
          aria-pressed={decision === 'ecartee'}
          disabled={enCours}
          onClick={() => lancer('ecarter')}
          className={`${BOUTON} ${decision === 'ecartee' ? 'border-gray-600 bg-gray-600 text-white' : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'}`}
        >
          {chargement('ecarter', <X className="h-4 w-4" />)}
          {decision === 'ecartee' ? 'Écartée' : 'Écarter'}
        </button>
        {!sondage && (
          <button
            type="button"
            disabled={enCours}
            onClick={() => lancer('sonder')}
            className={`${BOUTON} border-[#fed7aa] bg-[#fff7ed] text-[#a84d16] hover:bg-[#ffedd5]`}
          >
            {chargement('sonder', <Users className="h-4 w-4" />)}
            Sonder l’équipe
          </button>
        )}
      </div>

      {sondage && (
        <div className="mt-3 rounded-xl border bg-slate-50 p-3 text-sm">
          <p className="font-medium text-gray-900">Sondage ouvert : partagez ce lien avec vos équipes</p>
          <p className="mt-0.5 text-xs text-gray-600">
            La page présente la formation, sans prix. Chacun répond « intéressé » ou « pas intéressé », sans donner son nom. Les résultats
            s’affichent sur ce même lien.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 text-xs text-gray-800">{lienSondage ?? '…'}</code>
            <button type="button" onClick={copier} className={`${BOUTON} border-gray-200 bg-white text-gray-700 hover:bg-gray-50`}>
              {copie ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copie ? 'Copié' : 'Copier'}
            </button>
          </div>
          <p className="mt-2 text-xs font-medium text-gray-700">{phraseResultats(resultats)}</p>
        </div>
      )}

      {erreur && <p role="alert" className="mt-2 text-sm text-red-700">{erreur}</p>}
    </div>
  )
}
