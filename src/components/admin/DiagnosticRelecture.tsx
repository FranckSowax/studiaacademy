'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { enregistrerCatalogue, genererDiagnostic, refuserDiagnostic, utiliserPackGenerique } from '@/lib/diagnostic-ia/admin-actions'
import type { Catalogue, Tache } from '@/lib/diagnostic-ia/catalogue'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'

interface Props {
  diagnostic: Diagnostic
  /** Faux si aucune clé de modèle n'est configurée : seul le pack générique est proposé. */
  modeleDisponible: boolean
}

const nouvelleTache = (n: number): Tache => ({ id: `tache_${n}`, label: '', d: ['*'], kw: [], pistes: [] })

/**
 * Génération et relecture du catalogue d'une demande de diagnostic IA.
 *
 * @example
 * <DiagnosticRelecture diagnostic={diagnostic} modeleDisponible />
 */
export function DiagnosticRelecture({ diagnostic, modeleDisponible }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(diagnostic.erreur)
  const [defauts, setDefauts] = useState<string[]>(diagnostic.defauts)
  const [catalogue, setCatalogue] = useState<Catalogue | null>(diagnostic.config)
  const [motif, setMotif] = useState('')
  const departements = diagnostic.fiche.departements
  const modifiable = ['demande', 'a_valider'].includes(diagnostic.statut)

  const lancer = (action: () => Promise<{ ok: true; defauts?: string[] } | { ok: false; error: string }>) => {
    setMessage(null)
    startTransition(async () => {
      try {
        const r = await action()
        if (r.ok) {
          if (r.defauts) setDefauts(r.defauts)
          router.refresh()
        } else setMessage(r.error)
      } catch {
        setMessage('Action impossible pour le moment. Réessayez.')
      }
    })
  }

  const majTache = (i: number, valeurs: Partial<Tache>) =>
    setCatalogue((c) => (c ? { ...c, taches: c.taches.map((t, k) => (k === i ? { ...t, ...valeurs } : t)) } : c))

  const basculerDepartement = (i: number, id: string) => {
    if (!catalogue) return
    const actuel = catalogue.taches[i].d
    if (id === '*') return majTache(i, { d: ['*'] })
    const sansEtoile = actuel.filter((d) => d !== '*')
    const suivant = sansEtoile.includes(id) ? sansEtoile.filter((d) => d !== id) : [...sansEtoile, id]
    majTache(i, { d: suivant.length > 0 ? suivant : ['*'] })
  }

  return (
    <div className="space-y-6">
      {modifiable && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-5">
          <Button disabled={pending || !modeleDisponible} onClick={() => lancer(() => genererDiagnostic(diagnostic.id))} className="rounded-xl bg-[#e97e42] text-white hover:bg-[#d56f37]">
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
            {catalogue ? 'Régénérer avec le modèle' : 'Générer avec le modèle'}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => lancer(() => utiliserPackGenerique(diagnostic.id))} className="rounded-xl">
            Partir du pack générique
          </Button>
          {!modeleDisponible && <p className="text-sm text-gray-500">Aucun modèle configuré : seul le pack générique est disponible.</p>}
        </section>
      )}

      {message && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{message}</p>}

      {catalogue && (
        <>
          <section className={`rounded-2xl border p-5 ${defauts.length > 0 ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
            {defauts.length === 0 ? (
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><CheckCircle className="h-4 w-4" />Tous les contrôles passent.</p>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" />{defauts.length} point{defauts.length > 1 ? 's' : ''} à corriger</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{defauts.map((d) => <li key={d}>{d}</li>)}</ul>
              </>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border bg-white p-5">
            <label className="block text-sm font-semibold text-gray-700" htmlFor="diag-accroche">Phrase d&apos;accueil</label>
            <Input id="diag-accroche" maxLength={220} disabled={!modifiable} value={catalogue.accroche} onChange={(e) => setCatalogue({ ...catalogue, accroche: e.target.value })} />
          </section>

          <section className="space-y-3 rounded-2xl border bg-white p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Tâches ({catalogue.taches.length})</h2>
            {catalogue.taches.map((t, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-[#f0ebe3] p-3">
                <div className="flex items-center gap-2">
                  <Input aria-label={`Libellé de la tâche ${i + 1}`} maxLength={120} disabled={!modifiable} value={t.label} onChange={(e) => majTache(i, { label: e.target.value })} />
                  <span className={`w-12 flex-shrink-0 text-right text-xs ${t.label.length > 70 ? 'font-bold text-red-600' : 'text-gray-400'}`}>{t.label.length}/70</span>
                  {modifiable && (
                    <Button variant="ghost" size="icon" aria-label={`Retirer la tâche ${i + 1}`} onClick={() => setCatalogue({ ...catalogue, taches: catalogue.taches.filter((_, k) => k !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[{ id: '*', label: 'Tous' }, ...departements].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!modifiable}
                      aria-pressed={t.d.includes(d.id)}
                      onClick={() => basculerDepartement(i, d.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${t.d.includes(d.id) ? 'border-gray-900 bg-gray-900 text-white' : 'border-[#ece4d8] bg-white text-gray-600'}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <Input
                  aria-label={`Mots-clés de la tâche ${i + 1}`}
                  placeholder="Mots-clés séparés par des virgules (au moins 3)"
                  disabled={!modifiable}
                  value={t.kw.join(', ')}
                  onChange={(e) => majTache(i, { kw: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })}
                />
              </div>
            ))}
            {modifiable && (
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" className="rounded-xl" onClick={() => setCatalogue({ ...catalogue, taches: [...catalogue.taches, nouvelleTache(catalogue.taches.length + 1)] })}>
                  <Plus className="mr-1 h-4 w-4" />Ajouter une tâche
                </Button>
                <Button disabled={pending} onClick={() => lancer(() => enregistrerCatalogue(diagnostic.id, catalogue))} className="rounded-xl bg-gray-900 text-white">
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enregistrer et contrôler'}
                </Button>
              </div>
            )}
          </section>
        </>
      )}

      {modifiable && (
        <section className="space-y-3 rounded-2xl border bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Refuser la demande</h2>
          <Input aria-label="Motif du refus" maxLength={300} placeholder="Motif, montré au gérant" value={motif} onChange={(e) => setMotif(e.target.value)} />
          <Button variant="outline" disabled={pending || !motif.trim()} onClick={() => lancer(() => refuserDiagnostic(diagnostic.id, motif))} className="rounded-xl border-red-200 text-red-700">
            Refuser
          </Button>
        </section>
      )}
    </div>
  )
}
