'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { FREQUENCES } from '@/lib/diagnostic-ia/referentiels'
import { ajouterTache, enregistrerPoint, retirerTache } from '@/lib/entreprise/suivi-actions'
import {
  conseilPour, pointDe, progres, TACHES_MAX, USAGES, type EtatEcheance, type RappelAtelier, type TacheSuivie, type UsageIa,
} from '@/lib/entreprise/suivi-regles'

const CHAMP = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-[15px]'
const BOUTON = 'inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#e97e42] px-5 font-semibold text-white disabled:opacity-50'

const dateLongue = (jour: string) => new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateCourte = (jour: string) => new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' })
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Une durée et sa barre, à l'échelle de la plus longue des trois mesures. */
function Mesure({ libelle, minutes, max, detail }: { libelle: string; minutes: number | null; max: number; detail?: string }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr_7.5rem] items-center gap-3 text-sm">
      <dt className="text-gray-600">{libelle}</dt>
      <dd className="h-2.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
        {minutes !== null && <div className={`h-full rounded-full ${libelle === 'Avant' ? 'bg-gray-400' : 'bg-[#e97e42]'}`} style={{ width: `${Math.max(3, (minutes / max) * 100)}%` }} />}
      </dd>
      <dd className="text-right font-semibold tabular-nums text-gray-900">{minutes !== null ? `${minutes} min` : <span className="font-normal text-gray-500">{detail}</span>}</dd>
    </div>
  )
}

function FormulairePoint({ espaceId, tache, echeance, fermer }: { espaceId: string; tache: TacheSuivie; echeance: EtatEcheance; fermer: () => void }) {
  const router = useRouter()
  const actuel = pointDe(tache, echeance.jours)
  const [usage, setUsage] = useState<UsageIa | null>(actuel?.usage_ia ?? null)
  const [minutes, setMinutes] = useState(actuel?.minutes.toString() ?? '')
  const [blocage, setBlocage] = useState(actuel?.blocage ?? '')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()

  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    demarrer(async () => {
      const r = await enregistrerPoint(espaceId, tache.id, { usage_ia: usage, minutes, blocage })
      if (!r.ok) return setErreur(r.error)
      fermer()
      router.refresh()
    })
  }

  return (
    <form onSubmit={envoyer} className="space-y-4 rounded-xl border border-[#f3c9ab] bg-[#fff7ed] p-4">
      <p className="font-semibold text-gray-900">Votre point {echeance.libelle}</p>
      <fieldset>
        <legend className="text-sm font-medium text-gray-800">Utilisez-vous l’IA pour cette tâche ?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {USAGES.map((u) => (
            <button
              key={u.id}
              type="button"
              aria-pressed={usage === u.id}
              onClick={() => setUsage(u.id)}
              className={`min-h-[44px] rounded-full border px-4 text-sm font-semibold ${usage === u.id ? 'border-[#a84d16] bg-[#a84d16] text-white' : 'border-gray-300 bg-white text-gray-800'}`}
            >
              {u.label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium text-gray-800">
        Combien de minutes vous prend-elle aujourd’hui, relecture comprise ?
        <input className={CHAMP} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} required />
      </label>
      <label className="block text-sm font-medium text-gray-800">
        Un blocage ou une question ? <span className="font-normal text-gray-500">(facultatif)</span>
        <textarea className={CHAMP} rows={2} maxLength={500} value={blocage} onChange={(e) => setBlocage(e.target.value)} />
      </label>
      <button type="submit" disabled={!usage || enCours} className={BOUTON}>
        {enCours && <Loader2 className="h-4 w-4 animate-spin" />}
        Enregistrer mon point
      </button>
      {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
    </form>
  )
}

function CarteTache({ espaceId, tache, echeances, courante }: { espaceId: string; tache: TacheSuivie; echeances: EtatEcheance[]; courante: EtatEcheance | null }) {
  const router = useRouter()
  const [modifie, setModifie] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()
  const point = courante && pointDe(tache, courante.jours)
  const gain = courante && point ? progres([tache], courante.jours) : null
  const max = Math.max(tache.minutes_avant, ...tache.points.map((p) => p.minutes))

  const retirer = () => {
    if (!window.confirm(`Retirer « ${tache.intitule} » et ses mesures ?`)) return
    demarrer(async () => {
      const r = await retirerTache(espaceId, tache.id)
      if (r.ok) router.refresh()
      else setErreur(r.error)
    })
  }

  return (
    <li className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-gray-900">{tache.intitule}</h3>
          <p className="text-sm text-gray-500">{FREQUENCES.find((f) => f.id === tache.frequence)?.label}</p>
        </div>
        <button type="button" onClick={retirer} disabled={enCours} aria-label={`Retirer ${tache.intitule}`} className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-50 hover:text-red-700">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <dl className="space-y-2">
        <Mesure libelle="Avant" minutes={tache.minutes_avant} max={max} />
        {echeances.map((e) => (
          <Mesure
            key={e.jours}
            libelle={majuscule(e.libelle)}
            minutes={pointDe(tache, e.jours)?.minutes ?? null}
            max={max}
            detail={!e.ouverte ? dateCourte(e.ouvreLe) : e.jours === courante?.jours ? 'à remplir' : 'non rempli'}
          />
        ))}
      </dl>

      {point && gain && !modifie && (
        <div className="space-y-2 rounded-xl bg-gray-50 p-4 text-[15px] text-gray-800">
          <p className="font-semibold text-gray-900">
            {gain.gainPct > 0
              ? `Vous gagnez ${gain.gainPct} % de temps sur cette tâche${gain.heuresGagneesParAn > 0 ? `, soit environ ${gain.heuresGagneesParAn} h par an` : ''}.`
              : gain.gainPct === 0
                ? 'Cette tâche vous prend autant de temps qu’avant.'
                : 'Cette tâche vous prend plus de temps qu’avant pour le moment.'}
          </p>
          <p>{conseilPour(tache, point)}</p>
          <button type="button" onClick={() => setModifie(true)} className="min-h-[44px] text-sm font-semibold text-[#a84d16] underline">Modifier mon point</button>
        </div>
      )}
      {courante && (!point || modifie) && <FormulairePoint espaceId={espaceId} tache={tache} echeance={courante} fermer={() => setModifie(false)} />}
      {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
    </li>
  )
}

function NouvelleTache({ espaceId, suggestions, rappel }: { espaceId: string; suggestions: string[]; rappel: RappelAtelier }) {
  const router = useRouter()
  const [intitule, setIntitule] = useState('')
  const [frequence, setFrequence] = useState('')
  const [minutes, setMinutes] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()

  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    demarrer(async () => {
      const r = await ajouterTache(espaceId, { intitule, frequence, minutes_avant: minutes })
      if (!r.ok) return setErreur(r.error)
      setIntitule('')
      setFrequence('')
      setMinutes('')
      setErreur(null)
      router.refresh()
    })
  }

  return (
    <form onSubmit={envoyer} className="space-y-4 rounded-2xl border border-dashed border-gray-300 bg-white p-4 sm:p-5">
      <p className="font-semibold text-gray-900">Ajouter une tâche de mon travail</p>
      {rappel.engagement && (
        <div className="rounded-xl bg-[#fff7ed] p-3 text-sm text-gray-800">
          <p>À la fin de l’atelier, vous aviez écrit : « {rappel.engagement} »</p>
          <button type="button" onClick={() => setIntitule(rappel.engagement ?? '')} className="min-h-[44px] font-semibold text-[#a84d16] underline">Reprendre cette tâche</button>
        </div>
      )}
      <label className="block text-sm font-medium text-gray-800">
        La tâche
        <input className={CHAMP} list="suivi-suggestions" value={intitule} onChange={(e) => setIntitule(e.target.value)} maxLength={160} required placeholder="Par exemple : rédiger le compte rendu de réunion" />
      </label>
      <datalist id="suivi-suggestions">
        {suggestions.map((s) => <option key={s} value={s} />)}
      </datalist>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-gray-800">
          Je la fais
          <select className={CHAMP} value={frequence} onChange={(e) => setFrequence(e.target.value)} required>
            <option value="" disabled>Choisissez</option>
            {FREQUENCES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-800">
          Minutes par fois, avant la formation
          <input className={CHAMP} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} required />
        </label>
      </div>
      {rappel.mesures.length > 0 && (
        <details className="text-sm text-gray-700">
          <summary className="min-h-[44px] cursor-pointer py-2 font-medium">Revoir mes temps mesurés pendant l’atelier</summary>
          <ul className="space-y-1">
            {rappel.mesures.map((m) => <li key={m.titre}><span className="font-medium">{m.titre}</span> : {m.texte}</li>)}
          </ul>
        </details>
      )}
      <button type="submit" disabled={enCours} className={BOUTON}>
        {enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
        Ajouter la tâche
      </button>
      {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
    </form>
  )
}

/** Diagnostic personnel : le temps passé avant la formation, puis à 1 mois et à 3 mois, sur les mêmes tâches. */
export function MonDiagnostic({
  espaceId, taches, echeances, courante, suggestions, rappel,
}: {
  espaceId: string
  taches: TacheSuivie[]
  echeances: EtatEcheance[]
  courante: EtatEcheance | null
  suggestions: string[]
  rappel: RappelAtelier
}) {
  const prochaine = echeances.find((e) => !e.ouverte)
  const faits = courante ? taches.filter((t) => pointDe(t, courante.jours)).length : 0
  const total = courante ? progres(taches, courante.jours) : null
  return (
    <section aria-labelledby="mon-diagnostic" className="space-y-4">
      <div>
        <h2 id="mon-diagnostic" className="text-lg font-bold text-gray-900">Mon diagnostic : est-ce que l’IA m’aide au travail ?</h2>
        <p className="mt-1 text-[15px] text-gray-700">
          {taches.length === 0
            ? `Choisissez jusqu’à ${TACHES_MAX} tâches que vous faites vraiment. Vous comparerez le temps qu’elles prenaient avant la formation et celui d’aujourd’hui.`
            : courante && faits < taches.length
              ? `C’est le moment de votre point ${courante.libelle} : reprenez chaque tâche et indiquez le temps qu’elle prend aujourd’hui.`
              : prochaine
                ? `Prochain point ${prochaine.libelle}, à partir du ${dateLongue(prochaine.ouvreLe)}.`
                : 'Vos points sont remplis. Vous pouvez encore les modifier.'}
        </p>
      </div>

      {total && taches.length > 1 && faits > 1 && total.gainPct > 0 && (
        <p className="rounded-2xl bg-[#fff7ed] p-4 text-[15px] text-gray-900">
          Sur vos {faits} tâches mesurées {courante?.libelle}, vous gagnez <strong>{total.gainPct} %</strong> du temps
          {total.heuresGagneesParAn > 0 && <>, soit environ <strong>{total.heuresGagneesParAn} h par an</strong></>}.
        </p>
      )}

      {taches.length > 0 && (
        <ul className="space-y-4">
          {taches.map((t) => <CarteTache key={t.id} espaceId={espaceId} tache={t} echeances={echeances} courante={courante} />)}
        </ul>
      )}
      {taches.length < TACHES_MAX && <NouvelleTache espaceId={espaceId} suggestions={suggestions} rappel={rappel} />}
    </section>
  )
}
