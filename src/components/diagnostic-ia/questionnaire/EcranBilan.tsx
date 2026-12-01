'use client'

import { AlertTriangle, Award, CheckCircle, Loader2, Printer } from 'lucide-react'
import { libellePotentiel } from '@/lib/diagnostic-ia/baremes'
import { bilan, type EtatQuestionnaire } from '@/lib/diagnostic-ia/questionnaire'
import { BOUTON_PRINCIPAL, BOUTON_SECONDAIRE } from './Choix'

/** Où en est l'envoi tant qu'il n'a pas réussi. « attente » : à faire ou en cours, relances comprises. */
export type EtatEnvoi = 'attente' | 'echec' | 'clos' | 'refuse'

const ECHECS: Record<Exclude<EtatEnvoi, 'attente'>, string> = {
  echec: 'Vos réponses ne sont pas encore parties. Elles restent enregistrées sur ce téléphone.',
  clos: "Ce questionnaire est clos : vos réponses n'ont pas pu être envoyées.",
  refuse: "Une réponse n'a pas été acceptée. Revenez en arrière pour vérifier vos tâches.",
}

interface Props {
  etat: EtatQuestionnaire
  envoi: EtatEnvoi
  onReessayer: () => void
  onRevoirTaches: () => void
}

/**
 * Écran 5 : bilan personnel, état de l'envoi et impression.
 *
 * @example
 * <EcranBilan etat={etat} envoi="attente" onReessayer={relancer} onRevoirTaches={retourAuxTaches} />
 */
export function EcranBilan({ etat, envoi, onReessayer, onRevoirTaches }: Props) {
  const b = bilan(etat)

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-2xl font-extrabold text-[#141828]">Votre bilan</h1>

      <section className="rounded-3xl bg-[#141828] p-6 text-white print:border print:border-gray-400 print:bg-white print:text-gray-900">
        <p className="inline-flex items-center gap-2 rounded-full bg-[#e97e42] px-3 py-1.5 text-sm font-bold text-white print:border print:border-gray-400 print:bg-white print:text-gray-900">
          <Award className="h-4 w-4" aria-hidden="true" />{b.badge.label}
        </p>
        <p className="mt-4 font-heading text-4xl font-extrabold">{b.totalHeures} h par an</p>
        <p className="mt-1 text-lg">soit environ {b.jours} jour{b.jours > 1 ? 's' : ''} de travail</p>
        <p className="mt-4 text-sm font-bold">Potentiel moyen : {b.potentielMoyen} / 100</p>
      </section>

      <section>
        <h2 className="text-base font-bold text-gray-900">Vos tâches, de la plus prometteuse à la moins prometteuse</h2>
        <ol className="mt-3 space-y-2">
          {b.taches.map((t, i) => (
            <li key={i} className="flex gap-3 rounded-2xl border border-[#ece4d8] bg-white p-4">
              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-[#141828] text-sm font-bold text-white print:border print:border-gray-400 print:bg-white print:text-gray-900" aria-hidden="true">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="break-words font-semibold text-gray-900">{t.label}</p>
                <p className="mt-0.5 text-sm text-gray-700">{t.heures} h par an · {libellePotentiel(t.potentiel)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div role="status" className="print:hidden">
        {etat.envoye ? (
          <p className="flex items-start gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
            <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />Vos réponses sont bien parties. Merci !
          </p>
        ) : envoi === 'attente' ? (
          <p className="flex items-start gap-2 rounded-2xl border border-[#ece4d8] bg-white p-4 text-sm font-semibold text-gray-800">
            <Loader2 className="mt-0.5 h-4 w-4 flex-shrink-0 animate-spin" aria-hidden="true" />Envoi de vos réponses en cours…
          </p>
        ) : (
          <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />{ECHECS[envoi]}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 print:hidden">
        {!etat.envoye && envoi === 'echec' && (
          <button type="button" onClick={onReessayer} className={BOUTON_PRINCIPAL}>Réessayer</button>
        )}
        {!etat.envoye && envoi === 'refuse' && (
          <button type="button" onClick={onRevoirTaches} className={BOUTON_PRINCIPAL}>Revoir mes tâches</button>
        )}
        <button type="button" onClick={() => window.print()} className={BOUTON_SECONDAIRE}>
          <Printer className="h-5 w-5" aria-hidden="true" />Imprimer mon bilan
        </button>
      </div>
    </div>
  )
}
