import { BarresComptees, nombre } from '@/components/diagnostic-ia/BarresComptees'
import { CorpsSynthese } from '@/components/diagnostic-ia/SyntheseDirection'
import { SEUIL_REPONDANTS, type SyntheseStudia } from '@/lib/diagnostic-ia/synthese'

const CARTE = 'rounded-2xl border border-[#f0ebe3] bg-white p-4 sm:p-5'
const TITRE_BLOC = 'font-heading text-base font-bold text-[#141828]'
const COLONNE = 'px-2 py-2 font-semibold'
const CELLULE = 'px-2 py-2 align-top'
const DEFILEMENT =
  'mt-3 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141828]'

function Incoherentes({ nombreEcartees }: { nombreEcartees: number }) {
  if (nombreEcartees === 0) return <p className="text-sm text-gray-600">Aucune réponse incohérente écartée.</p>
  return (
    <p role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
      {nombreEcartees > 1
        ? `${nombre(nombreEcartees)} réponses incohérentes (plus de 1 600 h par an) sont écartées de tous les calculs. Elles restent visibles dans la liste des réponses.`
        : '1 réponse incohérente (plus de 1 600 h par an) est écartée de tous les calculs. Elle reste visible dans la liste des réponses.'}
    </p>
  )
}

function CasCandidats({ cas }: { cas: SyntheseStudia['casCandidats'] }) {
  return (
    <section className={CARTE}>
      <h3 className={TITRE_BLOC}>Cas candidats pour l&apos;atelier</h3>
      {cas.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Aucun cas pour le moment.</p>
      ) : (
        <div role="region" aria-label="Cas candidats pour l'atelier" tabIndex={0} className={DEFILEMENT}>
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Tâches classées par heures par an multipliées par le potentiel</caption>
            <thead>
              <tr className="text-gray-600">
                <th scope="col" className="py-2 pr-2 font-semibold">Tâche</th>
                <th scope="col" className={COLONNE}>Département</th>
                <th scope="col" className={COLONNE}>Fonction</th>
                <th scope="col" className={`${COLONNE} text-right`}>Heures</th>
                <th scope="col" className={`${COLONNE} text-right`}>Potentiel</th>
                <th scope="col" className={COLONNE}>Résultat idéal</th>
              </tr>
            </thead>
            <tbody>
              {cas.map((c, i) => (
                <tr key={i} className="border-t border-[#f0ebe3]">
                  <th scope="row" className="py-2 pr-2 align-top font-medium text-gray-900">
                    {c.label}
                    {c.custom && <span className="ml-2 whitespace-nowrap rounded-full bg-[#fff7ed] px-2 py-0.5 text-xs font-semibold text-[#a84d16]">tâche libre</span>}
                  </th>
                  <td className={CELLULE}>{c.departement}</td>
                  <td className={CELLULE}>{c.fonction}</td>
                  <td className={`${CELLULE} text-right font-semibold tabular-nums`}>{nombre(c.heures)}</td>
                  <td className={`${CELLULE} text-right tabular-nums`}>{c.potentiel}</td>
                  <td className={`${CELLULE} text-gray-700`}>{c.ideal || <span className="text-gray-500">Non précisé</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Questions({ questions }: { questions: string[] }) {
  return (
    <section className={CARTE}>
      <h3 className={TITRE_BLOC}>Questions posées ({questions.length})</h3>
      {questions.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Aucune question pour le moment.</p>
      ) : (
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-gray-800">
          {questions.map((q, i) => <li key={i} className="break-words">{q}</li>)}
        </ul>
      )}
    </section>
  )
}

/**
 * Tableau de bord de l'équipe Studia : les blocs montrés à la direction, sans fusion des
 * départements, plus les pistes de solution, les cas candidats et les questions posées.
 * Réservé aux pages admin : il affiche des fonctions et des textes libres (en JSX uniquement).
 *
 * @example
 * <DiagnosticSynthese synthese={synthesePourStudia(reponses, fiche, catalogue)} />
 */
export function DiagnosticSynthese({ synthese }: { synthese: SyntheseStudia }) {
  const pistes = synthese.pistes.map((p) => ({ id: p.id, label: p.label, valeur: p.heures }))
  return (
    <section aria-labelledby="synthese-studia-titre" className="space-y-4">
      <h2 id="synthese-studia-titre" className="font-heading text-xl font-bold text-gray-900">Synthèse des réponses</h2>
      <Incoherentes nombreEcartees={synthese.incoherentes} />
      {synthese.repondants === 0 ? (
        <p className={`${CARTE} text-sm text-gray-700`}>Aucune réponse cohérente pour le moment.</p>
      ) : (
        <>
          {synthese.repondants < SEUIL_REPONDANTS && (
            <p className="text-sm text-gray-700">
              Moins de {SEUIL_REPONDANTS} réponses cohérentes : le gérant ne voit pas encore de synthèse.
            </p>
          )}
          <CorpsSynthese synthese={synthese} avecPotentiel />
          <div className="grid gap-4 md:grid-cols-2">
            <BarresComptees titre="Pistes de solution" lignes={pistes} unite="heures" />
            <BarresComptees titre="Rapport aux outils d’IA" lignes={synthese.niveaux} unite="personnes" />
          </div>
          <CasCandidats cas={synthese.casCandidats} />
          <Questions questions={synthese.questions} />
        </>
      )}
    </section>
  )
}
