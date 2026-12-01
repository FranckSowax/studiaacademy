'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Download, Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { proposerFormationsDiagnostic } from '@/lib/diagnostic-ia/admin-actions'

interface Props {
  diagnosticId: string
  companyId: string
  /** Faux tant qu'aucune réponse n'est reçue : les liens d'export ne mèneraient qu'à une erreur. */
  exportable: boolean
}

type Bilan = { ajoutees: number; mises_a_jour: number; retirees: number }

const LIEN_EXPORT =
  'inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-400 bg-white px-4 text-sm font-semibold text-gray-900 hover:bg-[#fbf8f3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141828]'
const ACTION_IMPOSSIBLE = 'Action impossible pour le moment. Réessayez.'

/**
 * Barre d'actions du tableau de bord d'un diagnostic : proposer des formations dans le dossier
 * de l'entreprise, exporter les réponses.
 *
 * @example
 * <DiagnosticActions diagnosticId={diagnostic.id} companyId={diagnostic.company_id} exportable={reponses.length > 0} />
 */
export function DiagnosticActions({ diagnosticId, companyId, exportable }: Props) {
  const [pending, startTransition] = useTransition()
  const [bilan, setBilan] = useState<Bilan | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const exportVers = (format: 'csv' | 'json') => `/api/admin/diagnostics/${diagnosticId}/export?format=${format}`

  const proposer = () => {
    setErreur(null)
    setBilan(null)
    startTransition(async () => {
      try {
        const r = await proposerFormationsDiagnostic(diagnosticId)
        if (r.ok) setBilan(r)
        else setErreur(r.error)
      } catch {
        setErreur(ACTION_IMPOSSIBLE)
      }
    })
  }

  return (
    <section aria-label="Actions sur les réponses" className="space-y-3 rounded-2xl border border-[#f0ebe3] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={pending} onClick={proposer} className="min-h-11 rounded-xl bg-[#e97e42] font-bold text-white hover:bg-[#d56f37]">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          Proposer des formations
        </Button>
        {exportable && (
          <>
            <a href={exportVers('csv')} download className={LIEN_EXPORT}><Download className="h-4 w-4" aria-hidden="true" />Exporter en CSV</a>
            <a href={exportVers('json')} download className={LIEN_EXPORT}><Download className="h-4 w-4" aria-hidden="true" />Exporter en JSON</a>
          </>
        )}
      </div>
      {erreur && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erreur}</p>}
      {bilan && (
        <p role="status" className="text-sm text-gray-800">
          {bilan.ajoutees} ajoutée(s), {bilan.mises_a_jour} mise(s) à jour, {bilan.retirees} retirée(s).{' '}
          <Link href={`/admin/entreprise/${companyId}`} className="font-semibold text-[#a84d16] underline">
            Voir le dossier de l&apos;entreprise
          </Link>
        </p>
      )}
    </section>
  )
}
