'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react'
import type { QuestionnairePublic } from '@/lib/diagnostic-ia/lecture'
import {
  cleSauvegarde, construireEnvoi, etatInitial, lireSauvegarde, peutContinuer, VERSION_SAUVEGARDE,
  type Etape, type EtatQuestionnaire, type TacheSaisie,
} from '@/lib/diagnostic-ia/questionnaire'
import { ANNEAU, BOUTON_PRINCIPAL, BOUTON_SECONDAIRE } from './Choix'
import { EcranAuDela } from './EcranAuDela'
import { EcranBilan, type EtatEnvoi } from './EcranBilan'
import { EcranDetail } from './EcranDetail'
import { EcranProfil } from './EcranProfil'
import { EcranTaches } from './EcranTaches'

/** Attente avant chaque nouvelle tentative d'envoi. */
const DELAIS_RELANCE_MS = [2000, 5000, 10000]
const REPERES = [
  { valeur: '8', libelle: 'minutes' },
  { valeur: '3', libelle: 'tâches au plus' },
  { valeur: '1', libelle: 'bilan personnel' },
]

type Issue = 'ok' | Exclude<EtatEnvoi, 'attente'>

/** WHY: `crypto.randomUUID` n'existe que sur une page sécurisée (https ou localhost). */
const nouveauCid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

/** Une sauvegarde dont la tâche en cours a disparu repart de l'écran des tâches. */
const assainir = (e: EtatQuestionnaire): EtatQuestionnaire =>
  e.etape === 'detail' && !e.taches[e.indexTache] ? { ...e, etape: 'taches', indexTache: 0 } : e

const attendre = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Un essai d'envoi. Réseau coupé, 429 et 5xx valent « echec » : ils sont retentés. */
async function tenterEnvoi(code: string, corps: ReturnType<typeof construireEnvoi>): Promise<Issue> {
  try {
    const res = await fetch(`/api/d/${code}/reponses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    })
    if (res.ok) return 'ok'
    if (res.status === 409) return 'clos'
    return res.status === 400 || res.status === 413 ? 'refuse' : 'echec'
  } catch {
    return 'echec'
  }
}

/** Envoi avec relances : un premier essai, puis un par délai de `DELAIS_RELANCE_MS`. */
async function envoyerReponses(code: string, corps: ReturnType<typeof construireEnvoi>): Promise<Issue> {
  for (let essai = 0; ; essai++) {
    const issue = await tenterEnvoi(code, corps)
    if (issue !== 'echec' || essai >= DELAIS_RELANCE_MS.length) return issue
    await attendre(DELAIS_RELANCE_MS[essai])
  }
}

/** Part du parcours déjà franchie, de 0 à 100 : profil, tâches, un détail par tâche, au-delà, bilan. */
function avancement(e: EtatQuestionnaire, ecran: Etape): number {
  const details = Math.max(e.taches.length, 1)
  const rang: Record<Etape, number> = {
    accueil: 0, profil: 1, taches: 2, detail: 3 + e.indexTache, au_dela: 3 + details, bilan: 4 + details,
  }
  return Math.round((100 * rang[ecran]) / (4 + details))
}

/** Sauvegarde du navigateur, ou questionnaire vide. `reprise` : une saisie entamée a été retrouvée. */
function chargerDepart(code: string): { etat: EtatQuestionnaire; reprise: boolean } {
  let sauvegarde: EtatQuestionnaire | null = null
  try {
    sauvegarde = lireSauvegarde(localStorage.getItem(cleSauvegarde(code)))
  } catch {
    // Stockage refusé (navigation privée) : on repart d'un questionnaire vide.
  }
  return sauvegarde
    ? { etat: assainir(sauvegarde), reprise: sauvegarde.etape !== 'accueil' }
    : { etat: etatInitial(nouveauCid()), reprise: false }
}

const sansAbonnement = () => () => {}

/**
 * Questionnaire de diagnostic IA rempli par un employé, sans compte : six écrans, sauvegarde
 * dans le navigateur à chaque réponse, envoi à l'arrivée sur le bilan.
 * WHY: le serveur ne connaît pas la sauvegarde. Il rend « Chargement… », l'hydratation aussi ;
 * le parcours n'est monté qu'ensuite, dans le navigateur — aucun écart d'hydratation possible.
 *
 * @example
 * <Questionnaire questionnaire={lu.questionnaire} />
 */
export function Questionnaire({ questionnaire }: { questionnaire: QuestionnairePublic }) {
  const dansLeNavigateur = useSyncExternalStore(sansAbonnement, () => true, () => false)
  if (!dansLeNavigateur) {
    return <p className="flex min-h-screen items-center justify-center bg-[#fbf8f3] text-gray-700">Chargement…</p>
  }
  return <Parcours questionnaire={questionnaire} />
}

/** Le parcours lui-même : n'est jamais rendu sur le serveur, il peut donc lire le navigateur dès son montage. */
function Parcours({ questionnaire }: { questionnaire: QuestionnairePublic }) {
  const { code } = questionnaire
  const [depart] = useState(() => chargerDepart(code))
  const [etat, setEtat] = useState(depart.etat)
  /** Tant que la reprise est proposée, l'accueil reste affiché quelle que soit l'étape sauvegardée. */
  const [reprise, setReprise] = useState(depart.reprise)
  const [envoi, setEnvoi] = useState<EtatEnvoi>('attente')
  const envoiEnCours = useRef(false)
  const contenu = useRef<HTMLElement>(null)
  const dejaAffiche = useRef(false)

  useEffect(() => {
    try {
      localStorage.setItem(cleSauvegarde(code), JSON.stringify({ version: VERSION_SAUVEGARDE, etat }))
    } catch {
      // Stockage refusé : le questionnaire reste utilisable, sans reprise possible.
    }
  }, [code, etat])

  const ecran: Etape = reprise ? 'accueil' : etat.etape
  const { indexTache } = etat

  useEffect(() => {
    window.scrollTo(0, 0)
    // Le lecteur d'écran repart du haut du nouvel écran ; pas au premier affichage.
    if (dejaAffiche.current) contenu.current?.focus({ preventScroll: true })
    dejaAffiche.current = true
  }, [ecran, indexTache])

  // Envoi à l'arrivée sur le bilan, et à chaque retour de `envoi` à « attente » (bouton « Réessayer »).
  useEffect(() => {
    if (ecran !== 'bilan' || etat.envoye || envoi !== 'attente') return
    // WHY: garde par ref — en mode strict les effets tournent deux fois, et l'envoi ne doit partir qu'une fois.
    if (envoiEnCours.current) return
    envoiEnCours.current = true
    void envoyerReponses(code, construireEnvoi(etat)).then((issue) => {
      envoiEnCours.current = false
      if (issue === 'ok') setEtat((a) => ({ ...a, envoye: true }))
      else setEnvoi(issue)
    })
  }, [code, ecran, envoi, etat])

  const maj = (valeurs: Partial<EtatQuestionnaire>) => setEtat((a) => ({ ...a, ...valeurs }))
  const majTache = (valeurs: Partial<TacheSaisie>) =>
    maj({ taches: etat.taches.map((t, i) => (i === indexTache ? { ...t, ...valeurs } : t)) })

  const continuer = () => {
    if (ecran === 'profil') return maj({ etape: 'taches' })
    if (ecran === 'taches') return maj({ etape: 'detail', indexTache: 0 })
    if (ecran === 'detail') return maj(indexTache < etat.taches.length - 1 ? { indexTache: indexTache + 1 } : { etape: 'au_dela' })
    maj({ etape: 'bilan' })
  }

  const retour = () => {
    if (ecran === 'profil') return maj({ etape: 'accueil' })
    if (ecran === 'taches') return maj({ etape: 'profil' })
    if (ecran === 'detail') return maj(indexTache > 0 ? { indexTache: indexTache - 1 } : { etape: 'taches' })
    maj({ etape: 'detail', indexTache: etat.taches.length - 1 })
  }

  const recommencer = () => {
    setEtat(etatInitial(etat.cid))
    setReprise(false)
  }

  const revoirTaches = () => {
    setEnvoi('attente')
    maj({ etape: 'taches' })
  }

  const progression = avancement(etat, ecran)
  const navigation = ecran !== 'accueil' && ecran !== 'bilan'

  return (
    <div className="min-h-screen bg-[#fbf8f3] text-gray-900 print:bg-white">
      <header className="sticky top-0 z-10 bg-[#fbf8f3] print:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4 px-4 py-3">
          <span className="flex-shrink-0 font-heading text-sm font-extrabold text-[#141828]">Studia Academy</span>
          <span className="truncate text-sm font-semibold text-gray-700">{questionnaire.entreprise}</span>
        </div>
        <div
          role="progressbar"
          aria-label="Avancement du questionnaire"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progression}
          className="h-1.5 bg-[#ece4d8]"
        >
          <div className="h-full bg-[#e97e42] transition-[width] duration-300" style={{ width: `${progression}%` }} />
        </div>
      </header>

      <main ref={contenu} tabIndex={-1} className={`mx-auto max-w-xl px-4 pt-6 outline-none ${navigation ? 'pb-28' : 'pb-10'}`}>
        {ecran === 'accueil' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-heading text-4xl font-extrabold leading-tight text-[#141828]">Où part votre temps ?</h1>
              <p className="mt-3 text-lg text-gray-700">{questionnaire.accroche}</p>
            </div>
            <ul className="grid grid-cols-3 gap-2">
              {REPERES.map((r) => (
                <li key={r.libelle} className="rounded-2xl border border-[#ece4d8] bg-white p-3 text-center">
                  <span className="block font-heading text-3xl font-extrabold text-[#141828]">{r.valeur}</span>{' '}
                  <span className="block text-sm font-medium leading-snug text-gray-700">{r.libelle}</span>
                </li>
              ))}
            </ul>
            <p className="flex items-start gap-3 rounded-2xl bg-[#141828] p-4 text-sm text-white">
              <Lock className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
              Vos réponses individuelles sont confidentielles. Seules des synthèses par département sont transmises à la direction.
            </p>
            {reprise ? (
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => setReprise(false)} className={BOUTON_PRINCIPAL}>
                  Reprendre où j&apos;en étais<ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
                <button type="button" onClick={recommencer} className={`min-h-11 rounded-xl px-4 text-sm font-bold text-[#141828] underline ${ANNEAU}`}>
                  Recommencer
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => maj({ etape: 'profil' })} className={`w-full ${BOUTON_PRINCIPAL}`}>
                Commencer<ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {ecran === 'profil' && <EcranProfil questionnaire={questionnaire} etat={etat} maj={maj} />}
        {ecran === 'taches' && <EcranTaches questionnaire={questionnaire} etat={etat} maj={maj} />}
        {ecran === 'detail' && (
          <EcranDetail tache={etat.taches[indexTache]} index={indexTache} total={etat.taches.length} majTache={majTache} />
        )}
        {ecran === 'au_dela' && <EcranAuDela questionnaire={questionnaire} etat={etat} maj={maj} />}
        {ecran === 'bilan' && (
          <EcranBilan etat={etat} envoi={envoi} onReessayer={() => setEnvoi('attente')} onRevoirTaches={revoirTaches} />
        )}
      </main>

      {navigation && (
        <nav aria-label="Navigation du questionnaire" className="fixed inset-x-0 bottom-0 z-10 border-t border-[#ece4d8] bg-[#fbf8f3] print:hidden">
          <div className="mx-auto flex max-w-xl gap-3 px-4 py-3">
            <button type="button" onClick={retour} className={BOUTON_SECONDAIRE}>
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />Retour
            </button>
            <button type="button" disabled={!peutContinuer(etat, ecran, indexTache)} onClick={continuer} className={`flex-1 ${BOUTON_PRINCIPAL}`}>
              {ecran === 'au_dela' ? 'Voir mon bilan' : 'Continuer'}
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}
