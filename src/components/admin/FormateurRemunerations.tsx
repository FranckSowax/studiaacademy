'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BadgeStatutRemuneration } from '@/components/formateur/BadgeStatutRemuneration'
import { cn } from '@/lib/utils'
import { jourCourt } from '@/lib/studia-live/suivi-regles'
import {
  ajouterLigneLibre,
  annulerPaiement,
  annulerRemuneration,
  enregistrerRemunerationSession,
  marquerPaye,
} from '@/lib/formateur/remuneration-actions'
import { formatFcfa, type LigneRemuneration } from '@/lib/formateur/remuneration-regles'

type Resultat = { ok: true } | { ok: false; error: string }

const BOUTON = 'bg-[#e97e42] text-white hover:bg-[#d56a2e]'

/** Une action serveur, son état d'attente et son retour (erreur ou confirmation). */
function useAction() {
  const [enCours, demarrer] = useTransition()
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)
  const lancer = (action: () => Promise<Resultat>, confirmation: string, apres?: () => void) =>
    demarrer(async () => {
      setRetour(null)
      const r = await action()
      setRetour(r.ok ? { ok: true, texte: confirmation } : { ok: false, texte: r.error })
      if (r.ok) apres?.()
    })
  return { enCours, retour, lancer }
}

function Retour({ retour }: { retour: { ok: boolean; texte: string } | null }) {
  if (!retour) return null
  return retour.ok ? (
    <p role="status" className="text-sm text-green-700">{retour.texte}</p>
  ) : (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{retour.texte}</p>
  )
}

export interface SessionARemunerer {
  id: string
  titre: string
  date: string | null
}

function LigneSession({ collaboratorId, session }: { collaboratorId: string; session: SessionARemunerer }) {
  const [montant, setMontant] = useState('')
  const { enCours, retour, lancer } = useAction()
  const champ = `montant-${session.id}`
  const enregistrer = (e: FormEvent) => {
    e.preventDefault()
    lancer(() => enregistrerRemunerationSession(collaboratorId, session.id, montant), 'Rémunération enregistrée.')
  }
  return (
    <li className="px-4 py-3">
      <form onSubmit={enregistrer} className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900">{session.titre}</p>
          <p className="text-xs text-gray-500">{jourCourt(session.date)}</p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label htmlFor={champ} className="block text-xs font-medium text-gray-700">Montant (FCFA)</label>
            <Input id={champ} inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="ex. 25 000" className="w-32 bg-white" />
          </div>
          <Button type="submit" disabled={enCours || montant.trim() === ''} className={BOUTON}>
            {enCours ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      </form>
      <div className="mt-2"><Retour retour={retour} /></div>
    </li>
  )
}

/**
 * Sessions Studia Live animées par le formateur qui n'ont pas encore de rémunération.
 *
 * @example
 * <SessionsARemunerer collaboratorId={fiche.id} sessions={sessions} />
 */
export function SessionsARemunerer({ collaboratorId, sessions }: { collaboratorId: string; sessions: SessionARemunerer[] }) {
  if (sessions.length === 0) {
    return <p className="rounded-2xl border border-dashed border-[#f0ebe3] bg-white p-5 text-center text-sm text-gray-500">Toutes ses sessions animées ont une rémunération.</p>
  }
  return (
    <ul className="divide-y divide-[#f0ebe3] rounded-2xl border border-[#f0ebe3] bg-white">
      {sessions.map((s) => <LigneSession key={s.id} collaboratorId={collaboratorId} session={s} />)}
    </ul>
  )
}

function ActionsLigne({ ligne, aujourdhui }: { ligne: LigneRemuneration; aujourdhui: string }) {
  const [mode, setMode] = useState<'aucun' | 'payer' | 'annuler'>('aucun')
  const [date, setDate] = useState(aujourdhui)
  const [reference, setReference] = useState('')
  const { enCours, retour, lancer } = useAction()
  const fermer = () => setMode('aucun')

  if (ligne.statut === 'annule') return <span className="text-xs text-gray-400">—</span>

  if (mode === 'payer') {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          lancer(() => marquerPaye(ligne.id, { date, reference }), 'Paiement noté.', fermer)
        }}
        className="space-y-2"
      >
        <div>
          <label htmlFor={`date-${ligne.id}`} className="block text-xs font-medium text-gray-700">Date du paiement</label>
          <Input id={`date-${ligne.id}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40 bg-white" />
        </div>
        <div>
          <label htmlFor={`ref-${ligne.id}`} className="block text-xs font-medium text-gray-700">Référence (facultative)</label>
          <Input id={`ref-${ligne.id}`} value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} className="w-40 bg-white" />
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={enCours} className={BOUTON}>Confirmer</Button>
          <Button type="button" size="sm" variant="outline" onClick={fermer}>Retour</Button>
        </div>
        <Retour retour={retour} />
      </form>
    )
  }

  if (mode === 'annuler') {
    return (
      <div className="space-y-2">
        <p className="text-xs text-gray-700">Annuler cette ligne ? Elle disparaîtra chez le formateur et ne pourra plus changer.</p>
        <div className="flex gap-2">
          <Button size="sm" variant="destructive" disabled={enCours} onClick={() => lancer(() => annulerRemuneration(ligne.id), 'Ligne annulée.', fermer)}>
            Oui, annuler
          </Button>
          <Button size="sm" variant="outline" onClick={fermer}>Retour</Button>
        </div>
        <Retour retour={retour} />
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {ligne.statut === 'a_payer' ? (
          <>
            <Button size="sm" className={BOUTON} onClick={() => setMode('payer')}>Marquer payé</Button>
            <Button size="sm" variant="outline" onClick={() => setMode('annuler')}>Annuler</Button>
          </>
        ) : (
          <Button size="sm" variant="outline" disabled={enCours} onClick={() => lancer(() => annulerPaiement(ligne.id), 'Paiement annulé : la ligne est de nouveau à payer.')}>
            Annuler le paiement
          </Button>
        )}
      </div>
      <Retour retour={retour} />
    </div>
  )
}

/**
 * Toutes les rémunérations du formateur, annulées comprises (grisées), avec leurs actions.
 *
 * @example
 * <TableauRemunerationsAdmin lignes={lignes} aujourdhui={aujourdhuiLibreville()} />
 */
export function TableauRemunerationsAdmin({ lignes, aujourdhui }: { lignes: LigneRemuneration[]; aujourdhui: string }) {
  if (lignes.length === 0) {
    return <p className="rounded-2xl border border-dashed border-[#f0ebe3] bg-white p-5 text-center text-sm text-gray-500">Aucune rémunération enregistrée.</p>
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#f0ebe3] bg-white" role="region" aria-label="Rémunérations du formateur" tabIndex={0}>
      <table className="w-full min-w-[720px] text-sm">
        <caption className="sr-only">Rémunérations du formateur, les plus récentes d’abord, annulées comprises</caption>
        <thead className="bg-[#fbf8f3] text-left text-xs uppercase tracking-wide text-gray-500">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold">Date</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Libellé</th>
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">Montant</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Statut</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0ebe3]">
          {lignes.map((l) => (
            <tr key={l.id} className={cn('align-top', l.statut === 'annule' && 'bg-gray-50 text-gray-400')}>
              <td className="whitespace-nowrap px-4 py-3">{jourCourt(l.datePrestation)}</td>
              <th scope="row" className={cn('px-4 py-3 text-left font-medium', l.statut === 'annule' ? 'text-gray-400 line-through' : 'text-gray-900')}>
                {l.libelle}
                <span className="block text-xs font-normal text-gray-500">{l.liveSessionId ? 'Session Studia Live' : 'Ligne libre'}</span>
              </th>
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatFcfa(l.montant)}</td>
              <td className="min-w-[9rem] px-4 py-3">
                <BadgeStatutRemuneration statut={l.statut} />
                {l.statut === 'paye' && (
                  <span className="mt-1 block text-xs text-gray-500">
                    <span className="block whitespace-nowrap">le {jourCourt(l.payeLe)}</span>
                    {l.referencePaiement && <span className="block break-words">réf. {l.referencePaiement}</span>}
                  </span>
                )}
              </td>
              <td className="px-4 py-3"><ActionsLigne ligne={l} aujourdhui={aujourdhui} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Ajout d'une ligne libre : présentiel, préparation, prime.
 *
 * @example
 * <FormulaireLigneLibre collaboratorId={fiche.id} aujourdhui={aujourdhuiLibreville()} />
 */
export function FormulaireLigneLibre({ collaboratorId, aujourdhui }: { collaboratorId: string; aujourdhui: string }) {
  const [libelle, setLibelle] = useState('')
  const [date, setDate] = useState(aujourdhui)
  const [montant, setMontant] = useState('')
  const { enCours, retour, lancer } = useAction()
  const vider = () => {
    setLibelle('')
    setMontant('')
  }
  const ajouter = (e: FormEvent) => {
    e.preventDefault()
    lancer(() => ajouterLigneLibre(collaboratorId, { libelle, date, montant }), 'Ligne ajoutée.', vider)
  }
  return (
    <form onSubmit={ajouter} className="space-y-3 rounded-2xl border border-[#f0ebe3] bg-white p-4">
      <h3 className="font-heading text-base font-bold text-gray-900">Ajouter une ligne libre</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div>
          <label htmlFor="libre-libelle" className="block text-xs font-medium text-gray-700">Libellé</label>
          <Input id="libre-libelle" value={libelle} maxLength={200} onChange={(e) => setLibelle(e.target.value)} placeholder="Présentiel, préparation, prime…" className="bg-white" />
        </div>
        <div>
          <label htmlFor="libre-date" className="block text-xs font-medium text-gray-700">Date</label>
          <Input id="libre-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-white sm:w-40" />
        </div>
        <div>
          <label htmlFor="libre-montant" className="block text-xs font-medium text-gray-700">Montant (FCFA)</label>
          <Input id="libre-montant" inputMode="numeric" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="ex. 25 000" className="bg-white sm:w-36" />
        </div>
      </div>
      <Button type="submit" disabled={enCours} className={BOUTON}>{enCours ? 'Ajout…' : 'Ajouter'}</Button>
      <Retour retour={retour} />
    </form>
  )
}
