'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle, Clock, Loader2, RefreshCw, Search, Undo2, Wallet, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn, formatNumber } from '@/lib/utils'
import {
  classerPaiement,
  regulariserPaiement,
  rembourserPaiement,
  reverifierPaiement,
  type ResultatPaiement,
} from '@/lib/admin/paiements-actions'
import {
  METHODE_LABELS,
  STATUT_LABELS,
  TYPE_LABELS,
  actionsPermises,
  calculerTotaux,
  filtrerPaiements,
  type ActionPaiement,
  type FiltrePaiements,
  type LignePaiementAdmin,
  type StatutAffiche,
  type TypePaiement,
} from '@/lib/admin/paiements-regles'

const PAR_PAGE = 50
const PERIODES = [7, 30, 90, 365]

const STATUT_STYLES: Record<StatutAffiche, string> = {
  en_attente: 'bg-amber-50 text-amber-700',
  paye: 'bg-green-50 text-green-700',
  a_regulariser: 'bg-red-50 text-red-700',
  echec: 'bg-gray-100 text-gray-600',
  rembourse: 'bg-blue-50 text-blue-700',
}

const ACTION_LABELS: Record<ActionPaiement, string> = {
  reverifier: 'Revérifier',
  regulariser: 'Ouvrir l’accès',
  classer: 'Classer sans suite',
  rembourser: 'Marquer remboursé',
}

const AIDE_MOTIF: Partial<Record<ActionPaiement, string>> = {
  regulariser: 'Ce que vous avez contrôlé avant d’ouvrir l’accès (montant reçu, dossier).',
  classer: 'Pourquoi aucun accès n’est à ouvrir (déjà réglé autrement, doublon…).',
  rembourser: 'Motif du remboursement. L’accès, la réservation ou le dossier lié sera retiré.',
}

const fcfa = (n: number) => `${formatNumber(n)} FCFA`
const date = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Libreville' })
    : '—'

/**
 * Suivi des paiements Mobile Money : totaux, filtres, détail d'une ligne et
 * actions (revérifier, ouvrir l'accès, classer, marquer remboursé).
 *
 * @example
 * <PaiementsManager lignes={lignes} jours={30} />
 */
export function PaiementsManager({
  lignes,
  jours,
  depuis,
}: {
  lignes: LignePaiementAdmin[]
  jours: number
  /** Début de la période (ISO), calculé par le serveur. */
  depuis: string
}) {
  const router = useRouter()
  const [filtre, setFiltre] = useState<FiltrePaiements>({ statut: 'tous', type: 'tous', recherche: '' })
  const [page, setPage] = useState(0)
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [action, setAction] = useState<ActionPaiement | null>(null)
  const [motif, setMotif] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  const totaux = useMemo(() => calculerTotaux(lignes, depuis), [lignes, depuis])
  const visibles = useMemo(() => filtrerPaiements(lignes, filtre), [lignes, filtre])
  const pages = Math.max(1, Math.ceil(visibles.length / PAR_PAGE))
  const courante = Math.min(page, pages - 1)
  const tranche = visibles.slice(courante * PAR_PAGE, (courante + 1) * PAR_PAGE)

  const changerFiltre = (suite: Partial<FiltrePaiements>) => {
    setFiltre((f) => ({ ...f, ...suite }))
    setPage(0)
  }

  const fermerAction = () => {
    setAction(null)
    setMotif('')
  }

  const executer = async (ligne: LignePaiementAdmin, quoi: ActionPaiement) => {
    setOccupe(true)
    setRetour(null)
    let resultat: ResultatPaiement
    if (quoi === 'reverifier') resultat = await reverifierPaiement(ligne.origine, ligne.id)
    else if (quoi === 'regulariser') resultat = await regulariserPaiement(ligne.origine, ligne.id, motif)
    else if (quoi === 'classer') resultat = await classerPaiement(ligne.origine, ligne.id, motif)
    else resultat = await rembourserPaiement(ligne.origine, ligne.id, motif)
    setOccupe(false)
    setRetour({ ok: resultat.success, texte: resultat.success ? resultat.message : resultat.error })
    if (resultat.success) {
      fermerAction()
      router.refresh()
    }
  }

  const tuiles = [
    { label: `Encaissé (${jours} j)`, valeur: fcfa(totaux.encaisse), icon: Wallet, style: 'text-green-700' },
    { label: 'En attente', valeur: String(totaux.enAttente), icon: Clock, style: 'text-amber-700' },
    { label: 'À régulariser', valeur: String(totaux.aRegulariser), icon: AlertTriangle, style: 'text-red-700' },
    { label: 'Échecs', valeur: String(totaux.echecs), icon: XCircle, style: 'text-gray-600' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Paiements</h1>
          <p className="text-sm text-gray-500">Transactions Mobile Money des formations, événements et Formations IA.</p>
        </div>
        <label className="text-sm text-gray-600">
          Période{' '}
          <select
            value={jours}
            onChange={(e) => router.push(`/admin/paiements?jours=${e.target.value}`)}
            className="ml-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm"
          >
            {PERIODES.map((p) => (
              <option key={p} value={p}>
                {p === 365 ? '12 derniers mois' : `${p} derniers jours`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tuiles.map((t) => (
          <div key={t.label} className="rounded-2xl border bg-white p-4">
            <p className="flex items-center gap-1.5 text-xs text-gray-500">
              <t.icon className={cn('h-4 w-4', t.style)} />
              {t.label}
            </p>
            <p className={cn('mt-1 text-xl font-bold', t.style)}>{t.valeur}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            aria-label="Rechercher un paiement"
            placeholder="Nom, e-mail, téléphone ou référence"
            value={filtre.recherche}
            onChange={(e) => changerFiltre({ recherche: e.target.value })}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filtrer par statut"
          value={filtre.statut}
          onChange={(e) => changerFiltre({ statut: e.target.value as StatutAffiche | 'tous' })}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
        >
          <option value="tous">Tous les statuts</option>
          {(Object.keys(STATUT_LABELS) as StatutAffiche[]).map((s) => (
            <option key={s} value={s}>
              {STATUT_LABELS[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrer par type"
          value={filtre.type}
          onChange={(e) => changerFiltre({ type: e.target.value as TypePaiement | 'tous' })}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
        >
          <option value="tous">Tous les types</option>
          {(Object.keys(TYPE_LABELS) as TypePaiement[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {retour && (
        <p
          role="status"
          className={cn(
            'rounded-xl border px-4 py-2.5 text-sm',
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700',
          )}
        >
          {retour.texte}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border bg-white">
        {tranche.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">Aucun paiement ne correspond.</p>
        ) : (
          <ul className="divide-y">
            {tranche.map((l) => {
              const cle = `${l.origine}:${l.id}`
              const detail = ouverte === cle
              const actions = actionsPermises(l.statut)
              return (
                <li key={cle}>
                  <button
                    type="button"
                    aria-expanded={detail}
                    onClick={() => {
                      setOuverte(detail ? null : cle)
                      fermerAction()
                    }}
                    className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 sm:grid-cols-[1.4fr_1.4fr_auto_auto]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900">{l.personne}</span>
                      <span className="block truncate text-xs text-gray-600">{[l.email, l.telephone].filter(Boolean).join(' · ') || 'Coordonnées inconnues'}</span>
                      <span className="block truncate text-xs text-gray-500">{date(l.creeLe)}</span>
                    </span>
                    <span className="hidden min-w-0 sm:block">
                      <span className="block truncate text-sm text-gray-700">{l.objet}</span>
                      <span className="block text-xs text-gray-500">{TYPE_LABELS[l.type]}</span>
                    </span>
                    <span className="text-right text-sm font-semibold text-gray-900">{fcfa(l.montant)}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUT_STYLES[l.statut])}>
                      {STATUT_LABELS[l.statut]}
                    </span>
                  </button>

                  {detail && (
                    <div className="space-y-3 border-t bg-gray-50 px-4 py-4 text-sm">
                      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                        {[
                          ['Payé par', l.personne],
                          ['E-mail', l.email ?? '—'],
                          ['Téléphone', l.telephone ?? '—'],
                          ['Objet', `${l.objet} — ${TYPE_LABELS[l.type]}`],
                          ['Montant facturé', fcfa(l.montant)],
                          ['Montant payé', l.montantPaye === null ? '—' : fcfa(l.montantPaye)],
                          ['Opérateur', l.methode ? METHODE_LABELS[l.methode] : '—'],
                          ['Confirmé le', date(l.confirmeLe)],
                          ['Référence', l.reference],
                          ['Transaction', l.transaction ?? '—'],
                        ].map(([nom, valeur]) => (
                          <div key={nom} className="flex justify-between gap-3">
                            <dt className="text-gray-500">{nom}</dt>
                            <dd className="break-all text-right font-medium text-gray-900">{valeur}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="text-xs text-gray-600">
                        {l.userId ? (
                          <Link href={`/admin/users/${l.userId}`} className="font-semibold text-[#a84d16] underline underline-offset-2">
                            Ouvrir la fiche de l’utilisateur
                          </Link>
                        ) : l.origine === 'fia' ? (
                          'Inscription Formations IA : faite sans compte Studia Academy.'
                        ) : (
                          'Paiement sans compte Studia Academy relié.'
                        )}
                      </p>
                      {l.notes && <p className="whitespace-pre-line rounded-lg bg-white p-3 text-xs text-gray-700">{l.notes}</p>}
                      {l.reponse && (
                        <details className="text-xs text-gray-600">
                          <summary className="cursor-pointer">Réponse du portail</summary>
                          <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3">{JSON.stringify(l.reponse, null, 2)}</pre>
                        </details>
                      )}

                      {action && action !== 'reverifier' ? (
                        <div className="space-y-2 rounded-xl border bg-white p-3">
                          <label htmlFor={`motif-${cle}`} className="text-sm font-semibold text-gray-900">
                            {ACTION_LABELS[action]} — motif *
                          </label>
                          <p className="text-xs text-gray-500">{AIDE_MOTIF[action]}</p>
                          <Textarea id={`motif-${cle}`} rows={2} value={motif} onChange={(e) => setMotif(e.target.value)} />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant={action === 'rembourser' ? 'destructive' : 'default'}
                              disabled={occupe || !motif.trim()}
                              onClick={() => executer(l, action)}
                            >
                              {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmer'}
                            </Button>
                            <Button size="sm" variant="ghost" disabled={occupe} onClick={fermerAction}>
                              Annuler
                            </Button>
                          </div>
                        </div>
                      ) : (
                        actions.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {actions.map((a) => (
                              <Button
                                key={a}
                                size="sm"
                                variant={a === 'regulariser' ? 'default' : 'outline'}
                                disabled={occupe}
                                onClick={() => (a === 'reverifier' ? executer(l, a) : setAction(a))}
                              >
                                {a === 'reverifier' &&
                                  (occupe ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />)}
                                {a === 'regulariser' && <CheckCircle className="mr-1 h-4 w-4" />}
                                {a === 'rembourser' && <Undo2 className="mr-1 h-4 w-4" />}
                                {ACTION_LABELS[a]}
                              </Button>
                            ))}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-600">
          <span>
            {visibles.length} paiements — page {courante + 1} sur {pages}
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" disabled={courante === 0} onClick={() => setPage(courante - 1)}>
              Précédent
            </Button>
            <Button size="sm" variant="outline" disabled={courante >= pages - 1} onClick={() => setPage(courante + 1)}>
              Suivant
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}
