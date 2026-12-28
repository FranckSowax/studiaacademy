import { pointDe, USAGES, type EcheanceJours } from '@/lib/entreprise/suivi-regles'
import type { SuiviAdmin } from '@/lib/entreprise/suivi-acces'

const minutes = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('fr-FR')} min`)

/** Diagnostic de progrès des participants d'un espace : chiffres d'ensemble, puis liste réservée à l'équipe. */
export function EntrepriseProgres({ suivi }: { suivi: SuiviAdmin }) {
  const { resume, personnes, erreur } = suivi
  const cellule = (t: SuiviAdmin['personnes'][number]['taches'][number], jours: EcheanceJours) => {
    const p = pointDe(t, jours)
    return p ? `${p.minutes} min (${USAGES.find((u) => u.id === p.usage_ia)?.label.toLowerCase()})` : '—'
  }
  return (
    <div className="space-y-3 rounded-xl border p-3">
      <div>
        <p className="text-sm font-semibold text-gray-900">Progrès des participants</p>
        <p className="text-xs text-gray-500">Dans son compte, chaque participant mesure ses tâches avant la formation, à 1 mois et à 3 mois.</p>
      </div>
      {erreur ? (
        <p className="rounded-lg bg-gray-50 p-2 text-sm text-gray-700">{erreur}</p>
      ) : resume.personnes === 0 ? (
        <p className="text-sm text-gray-700">Aucun participant n’a encore choisi ses tâches.</p>
      ) : (
        <>
          <p className="text-sm text-gray-700">
            {resume.personnes} participant{resume.personnes > 1 ? 's' : ''}, {resume.taches} tâche{resume.taches > 1 ? 's' : ''} suivie{resume.taches > 1 ? 's' : ''}.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Résultats d’ensemble par échéance</caption>
              <thead className="text-xs text-gray-500">
                <tr><th className="py-1 pr-3">Échéance</th><th className="py-1 pr-3">Réponses</th><th className="py-1 pr-3">Médiane avant</th><th className="py-1 pr-3">Médiane après</th><th className="py-1">Temps gagné</th></tr>
              </thead>
              <tbody className="divide-y tabular-nums">
                {resume.echeances.map((e) => (
                  <tr key={e.jours}>
                    <td className="py-1.5 pr-3 first-letter:uppercase">{e.libelle}</td>
                    <td className="py-1.5 pr-3">{e.personnes} sur {resume.personnes}</td>
                    <td className="py-1.5 pr-3">{minutes(e.mediane_avant)}</td>
                    <td className="py-1.5 pr-3">{minutes(e.mediane_apres)}</td>
                    <td className="py-1.5">{e.progres ? `${e.progres.gainPct} % (${e.progres.heuresGagneesParAn} h par an)` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-gray-800">Détail par participant (réservé à l’équipe Studia)</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-gray-500">
                  <tr><th className="py-1 pr-3">Participant</th><th className="py-1 pr-3">Tâche</th><th className="py-1 pr-3">Avant</th><th className="py-1 pr-3">À 1 mois</th><th className="py-1 pr-3">À 3 mois</th><th className="py-1">Blocage</th></tr>
                </thead>
                <tbody className="divide-y">
                  {personnes.flatMap((p) =>
                    p.taches.map((t) => (
                      <tr key={t.id} className="align-top">
                        <td className="py-1.5 pr-3">{p.nom}</td>
                        <td className="py-1.5 pr-3">{t.intitule}</td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">{t.minutes_avant} min</td>
                        <td className="py-1.5 pr-3">{cellule(t, 30)}</td>
                        <td className="py-1.5 pr-3">{cellule(t, 90)}</td>
                        <td className="py-1.5">{t.points.map((x) => x.blocage).filter(Boolean).join(' / ')}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-gray-500">Cette liste n’est jamais transmise à la direction de l’entreprise : elle ne reçoit que les chiffres d’ensemble.</p>
            </div>
          </details>
        </>
      )}
    </div>
  )
}
