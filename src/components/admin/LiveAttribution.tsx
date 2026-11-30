'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Loader2, Search, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { attribuerSession } from '@/lib/studia-live/attribution-actions'
import {
  STATUT_SESSION_LABELS,
  aUnDoublonDeDate,
  ecartAnimateur,
  filtrerSessions,
  motifNonAttribuable,
  peutAttribuer,
  type AttributionResume,
  type FiltreSessions,
  type FormateurAttribuable,
  type SessionAttribuable,
  type StatutSessionLive,
} from '@/lib/studia-live/attribution-regles'

const STATUT_STYLES: Record<StatutSessionLive, string> = {
  preparation: 'bg-blue-50 text-blue-700',
  en_cours: 'bg-amber-50 text-amber-700',
  cloturee: 'bg-gray-100 text-gray-600',
}

const date = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : 'Date à préciser'

/**
 * Onglet « Attribution » : sessions Studia Live de la section Studia Academy,
 * avec leur animateur, et attribution d'une session en préparation à un
 * formateur désigné.
 *
 * @example
 * <LiveAttribution sessions={sessions} formateurs={formateurs} attributions={attributions} />
 */
export function LiveAttribution({
  sessions,
  formateurs,
  attributions,
}: {
  sessions: SessionAttribuable[]
  formateurs: FormateurAttribuable[]
  attributions: AttributionResume[]
}) {
  const router = useRouter()
  const [filtre, setFiltre] = useState<FiltreSessions>({ statut: 'preparation', recherche: '' })
  const [choix, setChoix] = useState<Record<string, string>>({})
  const [occupe, setOccupe] = useState<string | null>(null)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  const visibles = useMemo(() => filtrerSessions(sessions, filtre), [sessions, filtre])
  const parSession = useMemo(() => new Map(attributions.map((a) => [a.live_session_id, a.collaborator_id])), [attributions])
  const parId = useMemo(() => new Map(formateurs.map((f) => [f.id, f])), [formateurs])

  const attribuer = async (session: SessionAttribuable) => {
    const collaboratorId = choix[session.id]
    if (!collaboratorId) return
    setOccupe(session.id)
    setRetour(null)
    try {
      const r = await attribuerSession(session.id, collaboratorId)
      if (!r.ok) return setRetour({ ok: false, texte: r.error })
      setRetour({
        ok: !r.avertissement,
        texte: `« ${session.titre} » est confiée à ${r.formateur}.${r.avertissement ? ` ${r.avertissement}` : ' Un e-mail lui est envoyé.'}`,
      })
      router.refresh()
    } catch {
      setRetour({ ok: false, texte: 'Connexion interrompue. Réessayez.' })
    } finally {
      setOccupe(null)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/studia-live" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
          Sessions clôturées
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Attribution des sessions</h1>
        <p className="text-sm text-gray-500">
          Sessions de Studia Live, section Studia Academy. Attribuer une session en donne la main au formateur : elle
          passe dans son tableau de bord Studia Live.
        </p>
      </div>

      {formateurs.length === 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Aucun formateur actif. Ajoutez-en dans{' '}
          <Link href="/admin/collaborateurs" className="font-medium underline">
            Collaborateurs
          </Link>
          , avec le rôle « formateur ».
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            aria-label="Rechercher une session"
            placeholder="Titre, code ou animateur"
            value={filtre.recherche}
            onChange={(e) => setFiltre({ ...filtre, recherche: e.target.value })}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filtrer par état"
          value={filtre.statut}
          onChange={(e) => setFiltre({ ...filtre, statut: e.target.value as FiltreSessions['statut'] })}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
        >
          <option value="toutes">Tous les états</option>
          {(Object.keys(STATUT_SESSION_LABELS) as StatutSessionLive[]).map((s) => (
            <option key={s} value={s}>
              {STATUT_SESSION_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {retour && (
        <p
          role="status"
          className={cn(
            'rounded-xl border px-4 py-2.5 text-sm',
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-800',
          )}
        >
          {retour.texte}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border bg-white">
        {visibles.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">Aucune session ne correspond.</p>
        ) : (
          <ul className="divide-y">
            {visibles.map((s) => {
              const idEnregistre = parSession.get(s.id)
              const enregistre = parId.get(idEnregistre ?? '') ?? null
              // Attribuée ici à un collaborateur qui n'est plus dans la liste des formateurs actifs.
              const formateurInactif = Boolean(idEnregistre) && !enregistre
              const choisi = parId.get(choix[s.id] ?? '') ?? null
              const motif = choisi ? motifNonAttribuable(choisi) : null
              const doublon = choisi ? aUnDoublonDeDate(attributions, choisi.id, s.date_formation, s.id) : false
              return (
                <li key={s.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900">{s.titre}</p>
                      <p className="text-xs text-gray-500">
                        {date(s.date_formation)} · {s.formation_label ?? s.formation_code ?? 'Formation'} · code {s.code}
                      </p>
                      <p className="mt-1 text-xs text-gray-600">
                        Animateur : <strong>{s.formateur?.nom ?? s.formateur?.email ?? 'compte supprimé'}</strong>
                        {s.formateur?.nom && s.formateur.email ? ` (${s.formateur.email})` : ''}
                      </p>
                    </div>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUT_STYLES[s.statut])}>
                      {STATUT_SESSION_LABELS[s.statut]}
                    </span>
                  </div>

                  {ecartAnimateur(s, enregistre) && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-700">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      Attribuée ici à {enregistre?.nom}, mais Studia Live indique un autre animateur : il a été changé
                      directement dans Studia Live.
                    </p>
                  )}

                  {formateurInactif && <p className="text-xs text-gray-500">Attribuée ici à un formateur qui n’est plus actif.</p>}

                  {peutAttribuer(s.statut) && formateurs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Formateur pour ${s.titre}`}
                        value={choix[s.id] ?? ''}
                        disabled={occupe !== null}
                        onChange={(e) => setChoix({ ...choix, [s.id]: e.target.value })}
                        className="min-w-[200px] rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm"
                      >
                        <option value="">Choisir un formateur</option>
                        {formateurs.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.nom}
                            {motifNonAttribuable(f) ? ' — sans e-mail' : ''}
                          </option>
                        ))}
                      </select>
                      <Button size="sm" disabled={!choisi || Boolean(motif) || occupe !== null} onClick={() => attribuer(s)}>
                        {occupe === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="mr-1 h-4 w-4" />}
                        Attribuer
                      </Button>
                    </div>
                  )}
                  {motif && <p className="text-xs text-red-600">{motif}</p>}
                  {doublon && !motif && (
                    <p className="text-xs text-amber-700">Ce formateur a déjà une session ce jour-là. Vous pouvez tout de même l’attribuer.</p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
