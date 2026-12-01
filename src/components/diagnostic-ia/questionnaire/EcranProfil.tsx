'use client'

import type { QuestionnairePublic } from '@/lib/diagnostic-ia/lecture'
import type { EtatQuestionnaire } from '@/lib/diagnostic-ia/questionnaire'
import { FAMILLES, NIVEAUX_IA } from '@/lib/diagnostic-ia/referentiels'
import { CHAMP, Choix, LEGENDE } from './Choix'
import { tachesProposees } from './EcranTaches'

const AUTRE = 'autre'

interface Props {
  questionnaire: QuestionnairePublic
  etat: EtatQuestionnaire
  maj: (valeurs: Partial<EtatQuestionnaire>) => void
}

/**
 * Écran 1 : département, fonction et rapport aux outils d'intelligence artificielle.
 *
 * @example
 * <EcranProfil questionnaire={questionnaire} etat={etat} maj={maj} />
 */
export function EcranProfil({ questionnaire, etat, maj }: Props) {
  // WHY: une tâche du catalogue choisie pour un autre département ne serait plus proposée à l'écran suivant.
  const choisirDepartement = (dept: string) => {
    const proposees = new Set(tachesProposees(questionnaire.taches, dept).map((t) => t.id))
    maj({ dept, taches: etat.taches.filter((t) => t.custom || proposees.has(t.id)) })
  }

  return (
    <div className="space-y-8">
      <h1 className="font-heading text-2xl font-extrabold text-[#141828]">Votre profil</h1>

      <Choix
        legende="Votre département"
        options={[...questionnaire.departements, { id: AUTRE, label: 'Autre' }]}
        valeur={etat.dept || null}
        onChange={choisirDepartement}
      />

      {etat.dept === AUTRE && (
        <>
          <div>
            <label htmlFor="profil-dept-libre" className={LEGENDE}>Lequel ?</label>
            <input
              id="profil-dept-libre"
              type="text"
              maxLength={60}
              value={etat.deptLibre}
              onChange={(e) => maj({ deptLibre: e.target.value })}
              className={CHAMP}
            />
          </div>
          <Choix<string> legende="Votre famille de métier" options={FAMILLES} valeur={etat.famille} onChange={(famille) => maj({ famille })} />
        </>
      )}

      <div>
        <label htmlFor="profil-fonction" className={LEGENDE}>Votre fonction (en quelques mots)</label>
        <input
          id="profil-fonction"
          type="text"
          maxLength={80}
          autoComplete="organization-title"
          value={etat.fonction}
          onChange={(e) => maj({ fonction: e.target.value })}
          placeholder={`Ex. ${questionnaire.exemplesFonction[0] ?? 'Chef de service'}`}
          className={CHAMP}
        />
      </div>

      <Choix<number>
        legende="Votre rapport aux outils d'intelligence artificielle"
        options={NIVEAUX_IA}
        valeur={etat.level}
        onChange={(level) => maj({ level })}
      />
    </div>
  )
}
