'use client'

import { heuresParAn, joursDeTravail, libellePotentiel, potentiel } from '@/lib/diagnostic-ia/baremes'
import type { TacheSaisie } from '@/lib/diagnostic-ia/questionnaire'
import {
  DESTINATAIRES, DIFFICULTES, DUREES, FORMES, FREQUENCES, SOUHAITS, SOURCES, type DifficulteId, type SourceId,
} from '@/lib/diagnostic-ia/referentiels'
import { CHAMP, Choix, LEGENDE } from './Choix'

// Aucun message ne nomme une solution : l'effet de surprise est gardé pour l'atelier.
const MESSAGES: Record<ReturnType<typeof libellePotentiel>, string> = {
  'Fort potentiel': "Signal fort : c'est exactement le type de tâche que nous traiterons ensemble.",
  'Bon potentiel': 'Bonne piste : il y a du temps à regagner ici.',
  'Potentiel à explorer': 'À explorer : nous verrons ensemble ce qui peut être allégé.',
}

interface Props {
  tache: TacheSaisie
  /** Rang de la tâche, à partir de 0. */
  index: number
  total: number
  majTache: (valeurs: Partial<TacheSaisie>) => void
}

/**
 * Écran 3, répété pour chaque tâche : fréquence et durée, estimation en direct, puis le détail.
 *
 * @example
 * <EcranDetail tache={etat.taches[0]} index={0} total={etat.taches.length} majTache={majTache} />
 */
export function EcranDetail({ tache, index, total, majTache }: Props) {
  const indice = potentiel(tache)
  const heures = tache.freq && tache.dur ? heuresParAn(tache.freq, tache.dur) : 0
  const jours = joursDeTravail(heures)

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-[#a84d16]">Tâche {index + 1} sur {total}</p>
        <h1 className="mt-1 break-words font-heading text-2xl font-extrabold text-[#141828]">{tache.label}</h1>
      </div>

      <Choix legende="À quelle fréquence ?" options={FREQUENCES} valeur={tache.freq} onChange={(freq) => majTache({ freq })} />
      <Choix legende="Combien de temps à chaque fois ?" options={DUREES} valeur={tache.dur} onChange={(dur) => majTache({ dur })} />

      {indice !== null && (
        <>
          <div role="status" className="rounded-2xl bg-[#141828] p-5 text-white">
            <p className="font-heading text-xl font-extrabold">
              {heures} h par an, <span className="font-semibold">soit environ {jours} jour{jours > 1 ? 's' : ''} de travail</span>
            </p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
              <div className="h-full rounded-full bg-[#e97e42] transition-[width] duration-300" style={{ width: `${indice}%` }} />
            </div>
            <p className="mt-2 text-sm font-bold">{libellePotentiel(indice)} · {indice} / 100</p>
            <p className="mt-2 text-sm text-white/90">{MESSAGES[libellePotentiel(indice)]}</p>
          </div>

          <Choix<SourceId> multiple legende="D'où viennent les informations ?" options={SOURCES} valeur={tache.source} onChange={(source) => majTache({ source })} />
          <Choix<DifficulteId> multiple legende="Qu'est-ce qui vous coûte le plus ?" options={DIFFICULTES} valeur={tache.pain} onChange={(pain) => majTache({ pain })} />
          <Choix legende="Le résultat a-t-il toujours la même forme ?" options={FORMES} valeur={tache.format} onChange={(format) => majTache({ format })} />
          <Choix<string> multiple legende="Qui utilise le résultat ?" options={DESTINATAIRES} valeur={tache.audience} onChange={(audience) => majTache({ audience })} />
          <Choix<string>
            multiple
            max={2}
            legende="Si un assistant pouvait vous aider, vous lui confieriez d'abord…"
            options={SOUHAITS}
            valeur={tache.wish}
            onChange={(wish) => majTache({ wish })}
          />
          <div>
            <label htmlFor="detail-ideal" className={LEGENDE}>Décrivez en une phrase le résultat idéal (facultatif)</label>
            <textarea
              id="detail-ideal"
              rows={3}
              maxLength={300}
              value={tache.ideal}
              onChange={(e) => majTache({ ideal: e.target.value })}
              className={CHAMP}
            />
          </div>
        </>
      )}
    </div>
  )
}
