'use client'

import { Check, Plus, X } from 'lucide-react'
import type { QuestionnairePublic } from '@/lib/diagnostic-ia/lecture'
import { ajouterSaisieLibre, LIBELLE_LIBRE_MIN, TACHES_MAX, tacheVide, type EtatQuestionnaire } from '@/lib/diagnostic-ia/questionnaire'
import { ANNEAU, BOUTON_SECONDAIRE, CHAMP, LEGENDE } from './Choix'

/**
 * Tâches du catalogue proposées à un département : les siennes et les universelles.
 * Pour « Autre », aucun département ne correspond : il ne reste que les universelles.
 */
export const tachesProposees = (taches: QuestionnairePublic['taches'], dept: string) =>
  taches.filter((t) => t.d.includes('*') || t.d.includes(dept))

interface Props {
  questionnaire: QuestionnairePublic
  etat: EtatQuestionnaire
  maj: (valeurs: Partial<EtatQuestionnaire>) => void
  /**
   * Tâche en cours de frappe. WHY: tenue par le parcours, pas par cet écran — « Continuer » doit
   * pouvoir l'ajouter, sinon une tâche tapée sans passer par « Ajouter » serait perdue en silence.
   */
  saisie: string
  onSaisie: (texte: string) => void
  /** « Continuer » a été demandé avec une tâche tapée alors que les trois places sont prises. */
  saisieRefusee: boolean
}

/**
 * Écran 2 : jusqu'à trois tâches, choisies dans le catalogue ou saisies librement.
 *
 * @example
 * <EcranTaches questionnaire={questionnaire} etat={etat} maj={maj} saisie={saisie} onSaisie={setSaisie} saisieRefusee={false} />
 */
export function EcranTaches({ questionnaire, etat, maj, saisie, onSaisie, saisieRefusee }: Props) {
  const complet = etat.taches.length >= TACHES_MAX
  const saisieValide = saisie.trim().length >= LIBELLE_LIBRE_MIN
  const alerte = saisieRefusee && complet && saisieValide
  const libres = etat.taches.filter((t) => t.custom)
  const retirer = (id: string) => maj({ taches: etat.taches.filter((t) => t.id !== id) })

  const basculer = (id: string, label: string) => {
    if (etat.taches.some((t) => t.id === id)) retirer(id)
    else if (!complet) maj({ taches: [...etat.taches, tacheVide(id, label, false)] })
  }

  const ajouter = (e: React.FormEvent) => {
    e.preventDefault()
    if (!saisieValide) return
    const suite = ajouterSaisieLibre(etat.taches, saisie, `libre-${Date.now()}`)
    if (!suite.ok) return
    maj({ taches: suite.taches })
    onSaisie('')
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-[#141828]">Qu&apos;est-ce qui vous prend le plus de temps ?</h1>
        <div className="mt-2 flex items-center justify-between gap-3">
          <p id="taches-consigne" className="text-gray-700">Choisissez jusqu&apos;à 3 tâches.</p>
          <p role="status" className="flex-shrink-0 rounded-full bg-[#141828] px-3 py-1 text-sm font-bold text-white">
            <span className="sr-only">Tâches choisies : </span>{etat.taches.length} / {TACHES_MAX}
          </p>
        </div>
      </div>

      <ul aria-labelledby="taches-consigne" className="space-y-2">
        {tachesProposees(questionnaire.taches, etat.dept).map((t) => {
          const choisie = etat.taches.some((x) => x.id === t.id)
          return (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={choisie}
                disabled={complet && !choisie}
                onClick={() => basculer(t.id, t.label)}
                className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-base font-medium disabled:cursor-not-allowed disabled:text-gray-500 ${ANNEAU} ${
                  choisie ? 'border-gray-900 bg-gray-900 text-white' : 'border-[#ece4d8] bg-white text-gray-900'
                }`}
              >
                <span className="min-w-0 break-words">{t.label}</span>
                {choisie && <Check className="h-5 w-5 flex-shrink-0" aria-hidden="true" />}
              </button>
            </li>
          )
        })}
      </ul>

      <form onSubmit={ajouter}>
        <label htmlFor="tache-libre" className={LEGENDE}>Une autre tâche ?</label>
        <input
          id="tache-libre"
          type="text"
          maxLength={120}
          value={saisie}
          onChange={(e) => onSaisie(e.target.value)}
          placeholder="Décrivez-la en quelques mots"
          aria-describedby={alerte ? 'tache-libre-alerte' : undefined}
          className={CHAMP}
        />
        {alerte && (
          <p id="tache-libre-alerte" role="alert" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950">
            Vous avez déjà 3 tâches : retirez-en une pour ajouter celle-ci.
          </p>
        )}
        <button type="submit" disabled={complet || !saisieValide} className={`mt-3 disabled:cursor-not-allowed disabled:border-[#b9b0a2] disabled:text-gray-500 ${BOUTON_SECONDAIRE}`}>
          <Plus className="h-5 w-5" aria-hidden="true" />Ajouter
        </button>
      </form>

      {libres.length > 0 && (
        <ul aria-label="Tâches ajoutées" className="space-y-2">
          {libres.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 rounded-2xl bg-gray-900 py-1 pl-4 pr-1 text-base font-medium text-white">
              <span className="min-w-0 break-words">{t.label}</span>
              <button
                type="button"
                onClick={() => retirer(t.id)}
                className="inline-flex min-h-11 flex-shrink-0 items-center gap-1 rounded-xl px-3 text-sm font-bold text-white underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />Retirer<span className="sr-only"> {t.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
