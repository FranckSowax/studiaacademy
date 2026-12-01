'use client'

import type { QuestionnairePublic } from '@/lib/diagnostic-ia/lecture'
import type { EtatQuestionnaire } from '@/lib/diagnostic-ia/questionnaire'
import { FORMATS, FREINS, INTERETS } from '@/lib/diagnostic-ia/referentiels'
import { CHAMP, Choix, LEGENDE } from './Choix'

const enOptions = (libelles: readonly string[]) => libelles.map((l) => ({ id: l, label: l }))
const OPTIONS_FORMATS = enOptions(FORMATS)
const OPTIONS_FREINS = enOptions(FREINS)

interface Props {
  questionnaire: QuestionnairePublic
  etat: EtatQuestionnaire
  maj: (valeurs: Partial<EtatQuestionnaire>) => void
}

/**
 * Écran 4 : sujets à approfondir, format préféré, freins et question libre.
 *
 * @example
 * <EcranAuDela questionnaire={questionnaire} etat={etat} maj={maj} />
 */
export function EcranAuDela({ questionnaire, etat, maj }: Props) {
  // Les libellés des centres d'intérêt sont adaptés au secteur ; à défaut, ceux du référentiel.
  const interets = INTERETS.map((i) => ({ id: i.id as string, label: questionnaire.interetsLibelles[i.id] ?? i.label }))

  return (
    <div className="space-y-8">
      <h1 className="font-heading text-2xl font-extrabold text-[#141828]">Et au-delà</h1>

      <Choix<string> multiple legende="Quels sujets aimeriez-vous approfondir ?" options={interets} valeur={etat.interests} onChange={(interests) => maj({ interests })} />
      <Choix<string> multiple legende="Quel format vous conviendrait ?" options={OPTIONS_FORMATS} valeur={etat.formatPref} onChange={(formatPref) => maj({ formatPref })} />
      <Choix<string> multiple legende="Qu'est-ce qui pourrait vous freiner ?" options={OPTIONS_FREINS} valeur={etat.brakes} onChange={(brakes) => maj({ brakes })} />

      <div>
        <label htmlFor="au-dela-question" className={LEGENDE}>Une question ou une inquiétude ? (facultatif)</label>
        <textarea
          id="au-dela-question"
          rows={4}
          maxLength={500}
          value={etat.question}
          onChange={(e) => maj({ question: e.target.value })}
          className={CHAMP}
        />
      </div>
    </div>
  )
}
