import type { SyntheseDirection as Synthese } from '@/lib/diagnostic-ia/synthese'
import { BarresComptees, nombre } from './BarresComptees'

const CARTE = 'rounded-2xl border border-[#f0ebe3] bg-white p-4 sm:p-5'
const TITRE_BLOC = 'font-heading text-base font-bold text-[#141828]'
// WHY: à 375 px, quatre colonnes ne tiennent qu'avec des en-têtes plus petits et un nom de ligne
// qui se coupe proprement (césure française) ; sinon la dernière colonne sort de l'écran.
const EN_TETE_LIGNE = 'py-2 pr-2 text-xs font-semibold sm:text-sm'
const COLONNE = 'px-1.5 py-2 text-right text-xs font-semibold sm:px-2 sm:text-sm'
const NOMBRE = 'px-1.5 py-2 text-right tabular-nums sm:px-2'
// La largeur minimale garde le nom lisible ; au-delà de quatre colonnes, c'est le tableau qui défile.
const NOM_DE_LIGNE = 'min-w-[7.5rem] hyphens-auto py-2 pr-2 font-medium text-gray-900'
const LIGNE = 'border-t border-[#f0ebe3]'
// WHY: une zone qui défile horizontalement doit pouvoir recevoir le clavier, sinon ses colonnes
// de droite restent hors d'atteinte sans souris ni doigt.
const DEFILEMENT =
  'mt-3 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141828]'

function ChiffresCles({ synthese }: { synthese: Synthese }) {
  const chiffres = [
    { valeur: nombre(synthese.repondants), libelle: 'Répondants' },
    { valeur: nombre(synthese.heuresParAn), libelle: 'Heures par an' },
    { valeur: nombre(synthese.jours), libelle: 'Jours de travail' },
    { valeur: String(synthese.potentielMoyen), complement: 'sur 100', libelle: 'Potentiel moyen' },
  ]
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {chiffres.map((c) => (
        <li key={c.libelle} className="rounded-2xl bg-[#141828] p-4 text-white">
          <span className="block font-heading text-2xl font-extrabold tabular-nums">
            {c.valeur}
            {c.complement && <span className="text-sm font-semibold text-white/80"> {c.complement}</span>}
          </span>{' '}
          <span className="mt-1 block text-sm text-white/85">{c.libelle}</span>
        </li>
      ))}
    </ul>
  )
}

function TableauTaches({ taches, avecPotentiel }: { taches: Synthese['taches']; avecPotentiel: boolean }) {
  return (
    <section className={CARTE}>
      <h3 className={TITRE_BLOC}>Les tâches qui pèsent le plus</h3>
      <div role="region" aria-label="Les tâches qui pèsent le plus" tabIndex={0} className={DEFILEMENT}>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Tâches classées par heures par an</caption>
          <thead>
            <tr className="text-gray-600">
              <th scope="col" className={EN_TETE_LIGNE}>Tâche</th>
              <th scope="col" className={COLONNE}>Personnes</th>
              <th scope="col" className={`${COLONNE} whitespace-nowrap`}>Heures par an</th>
              {avecPotentiel && <th scope="col" className={COLONNE}>Potentiel</th>}
            </tr>
          </thead>
          <tbody>
            {taches.map((t) => (
              <tr key={t.id} className={LIGNE}>
                <th scope="row" className={NOM_DE_LIGNE}>{t.label}</th>
                <td className={NOMBRE}>{nombre(t.citations)}</td>
                <td className={`${NOMBRE} font-semibold`}>{nombre(t.heures)}</td>
                {avecPotentiel && <td className={NOMBRE}>{t.potentielMoyen}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function TableauDepartements({ departements }: { departements: Synthese['departements'] }) {
  return (
    <section className={CARTE}>
      <h3 className={TITRE_BLOC}>Par département</h3>
      {departements.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">Aucun département n&apos;atteint encore 3 répondants.</p>
      ) : (
        <div role="region" aria-label="Par département" tabIndex={0} className={DEFILEMENT}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Répondants et heures par an, par département</caption>
            <thead>
              <tr className="text-gray-600">
                <th scope="col" className={EN_TETE_LIGNE}>Département</th>
                <th scope="col" className={COLONNE}>Répondants</th>
                <th scope="col" className={COLONNE}>Effectif</th>
                <th scope="col" className={COLONNE}>Heures</th>
              </tr>
            </thead>
            <tbody>
              {/* L'index sert de clé : « Autres services » peut porter le même identifiant qu'un département nommé « Autres ». */}
              {departements.map((d, i) => (
                <tr key={i} className={LIGNE}>
                  <th scope="row" className={NOM_DE_LIGNE}>{d.label}</th>
                  <td className={NOMBRE}>{nombre(d.repondants)}</td>
                  <td className={NOMBRE}>
                    {d.effectif === null ? (
                      <>
                        <span aria-hidden="true">—</span> <span className="sr-only">non renseigné</span>
                      </>
                    ) : (
                      nombre(d.effectif)
                    )}
                  </td>
                  <td className={`${NOMBRE} font-semibold`}>{nombre(d.heures)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/**
 * Les blocs communs aux deux vues de la synthèse : chiffres clés, tâches, départements, puis
 * les listes comptées. `avecPotentiel` ajoute la colonne du potentiel (vue de l'équipe).
 *
 * @example
 * <CorpsSynthese synthese={synthese} />
 */
export function CorpsSynthese({ synthese, avecPotentiel = false }: { synthese: Synthese; avecPotentiel?: boolean }) {
  const forts = synthese.tachesFortPotentiel
  return (
    <div className="space-y-4">
      <ChiffresCles synthese={synthese} />
      <p className="text-sm text-gray-700">
        {forts > 1 ? `${nombre(forts)} tâches décrites ont` : forts === 1 ? '1 tâche décrite a' : 'Aucune tâche décrite n’a encore'} un fort potentiel
        (70 et plus sur 100).
      </p>
      <TableauTaches taches={synthese.taches} avecPotentiel={avecPotentiel} />
      <TableauDepartements departements={synthese.departements} />
      <div className="grid gap-4 md:grid-cols-2">
        <BarresComptees titre="Ce qui coûte le plus" lignes={synthese.difficultes} unite="heures" />
        <BarresComptees titre="D’où vient l’information" lignes={synthese.sources} unite="heures" />
        <BarresComptees titre="Sujets à approfondir" lignes={synthese.interets} unite="personnes" />
        <BarresComptees titre="Formats préférés" lignes={synthese.formats} unite="personnes" />
        <BarresComptees titre="Freins" lignes={synthese.freins} unite="personnes" />
      </div>
    </div>
  )
}

/**
 * Ce que le gérant lit à la place de la synthèse tant que le questionnaire reçoit des réponses.
 * WHY: une synthèse qui bouge à chaque réponse laisserait retrouver, par différence, ce que la
 * dernière personne a répondu. Elle n'est donc montrée qu'une fois le questionnaire clos.
 *
 * @example
 * {clos ? <SyntheseDirection synthese={synthese} /> : <SyntheseALaCloture />}
 */
export function SyntheseALaCloture() {
  return (
    <p role="status" className={`${CARTE} text-sm text-gray-700`}>
      La synthèse de vos équipes sera disponible à la clôture du questionnaire. En attendant, suivez le nombre de réponses par
      département ci-dessus.
    </p>
  )
}

/**
 * Synthèse montrée au gérant. WHY: le composant ne reçoit que l'objet agrégé calculé sur le
 * serveur ; il ne connaît ni les réponses, ni les fonctions, ni les textes libres.
 *
 * @example
 * <SyntheseDirection synthese={synthesePourDirection(reponses, fiche, catalogue)} />
 */
export function SyntheseDirection({ synthese }: { synthese: Synthese | null }) {
  if (!synthese) {
    return (
      <p role="status" className={`${CARTE} text-sm text-gray-700`}>
        Pas encore assez de réponses pour une synthèse (3 au minimum).
      </p>
    )
  }
  return (
    <section aria-labelledby="synthese-direction-titre" className="space-y-4">
      <h2 id="synthese-direction-titre" className="font-heading text-xl font-bold text-gray-900">Ce que vos équipes nous ont dit</h2>
      <CorpsSynthese synthese={synthese} />
      <p className="text-sm text-gray-600">
        Synthèse établie sur des réponses anonymes. Les départements de moins de 3 répondants sont regroupés. Les tâches et les choix
        cités par moins de 3 personnes ne sont pas détaillés.
      </p>
    </section>
  )
}
