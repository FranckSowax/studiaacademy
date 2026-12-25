'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { enregistrerDepartements } from '@/lib/diagnostic-ia/departements-actions'
import { FAMILLES } from '@/lib/diagnostic-ia/referentiels'

interface Ligne {
  label: string
  famille: string
  effectif: number | null
}
const MAX = 12

/**
 * Départements d'un diagnostic de prospection, proposés selon le secteur : à corriger avant de
 * valider l'e-mail. Une fois le questionnaire publié, seuls les effectifs restent modifiables.
 *
 * @example
 * <DepartementsEditeur diagnosticId={d.id} departements={d.fiche.departements} publie={d.statut === 'publie'} />
 */
export function DepartementsEditeur({ diagnosticId, departements, publie }: { diagnosticId: string; departements: Ligne[]; publie: boolean }) {
  const router = useRouter()
  const [lignes, setLignes] = useState<Ligne[]>(() => departements.map(({ label, famille, effectif }) => ({ label, famille, effectif })))
  const [info, setInfo] = useState<{ ok: boolean; texte: string } | null>(null)
  const [enCours, demarrer] = useTransition()
  const changer = (i: number, v: Partial<Ligne>) => setLignes((l) => l.map((x, j) => (j === i ? { ...x, ...v } : x)))
  const enregistrer = () =>
    demarrer(async () => {
      const r = await enregistrerDepartements(diagnosticId, lignes)
      setInfo(r.ok ? { ok: true, texte: 'Départements enregistrés.' } : { ok: false, texte: r.error })
      if (r.ok) router.refresh()
    })
  return (
    <details className="rounded-2xl border bg-white p-5 text-sm">
      <summary className="cursor-pointer font-semibold text-gray-900">Corriger les départements et les effectifs</summary>
      <p className="mt-2 text-gray-600">
        {publie
          ? 'Le questionnaire est publié : seuls les effectifs peuvent encore changer.'
          : 'Proposés selon le secteur, sans connaître l’entreprise. Changer un nom ou une famille recrée le catalogue de secours.'}{' '}
        Laissez l’effectif vide tant qu’il est inconnu.
      </p>
      <ul className="mt-3 space-y-2">
        {lignes.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <Input className="min-w-40 flex-1" value={l.label} disabled={publie} maxLength={60} aria-label="Nom du département" onChange={(e) => changer(i, { label: e.target.value })} />
            <select className="h-9 rounded-xl border border-input bg-white px-3 text-sm" value={l.famille} disabled={publie} aria-label="Famille" onChange={(e) => changer(i, { famille: e.target.value })}>
              {FAMILLES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
            <Input
              className="w-28"
              type="number"
              min={1}
              max={5000}
              value={l.effectif ?? ''}
              placeholder="Effectif"
              aria-label={`Effectif de ${l.label}`}
              onChange={(e) => changer(i, { effectif: e.target.value === '' ? null : Number(e.target.value) })}
            />
            {!publie && lignes.length > 1 && (
              <Button size="sm" variant="ghost" aria-label={`Retirer ${l.label}`} onClick={() => setLignes((x) => x.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!publie && lignes.length < MAX && (
          <Button size="sm" variant="outline" onClick={() => setLignes((l) => [...l, { label: '', famille: 'administration', effectif: null }])}><Plus className="mr-1 h-4 w-4" />Ajouter</Button>
        )}
        <Button size="sm" disabled={enCours} onClick={enregistrer}>{enCours && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Enregistrer</Button>
        {info && <p role="status" className={`text-xs ${info.ok ? 'text-emerald-700' : 'text-red-700'}`}>{info.texte}</p>}
      </div>
    </details>
  )
}
