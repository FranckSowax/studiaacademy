import Link from 'next/link'
import { LIBELLES_STATUT, type Diagnostic } from '@/lib/diagnostic-ia/lecture'

const TON: Record<string, string> = {
  demande: 'bg-amber-50 text-amber-800',
  generation: 'bg-blue-50 text-blue-700',
  a_valider: 'bg-violet-50 text-violet-700',
  publie: 'bg-emerald-50 text-emerald-700',
  clos: 'bg-gray-100 text-gray-600',
  refuse: 'bg-red-50 text-red-700',
}
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Libreville' })

/**
 * Liste des demandes de diagnostic IA, les plus récentes d'abord.
 *
 * @example
 * <DiagnosticsList diagnostics={diagnostics} />
 */
export function DiagnosticsList({ diagnostics }: { diagnostics: Diagnostic[] }) {
  if (diagnostics.length === 0) {
    return <p className="rounded-2xl border bg-white p-8 text-center text-sm text-gray-500">Aucune demande de diagnostic pour le moment.</p>
  }
  return (
    <ul className="divide-y rounded-2xl border bg-white">
      {diagnostics.map((d) => (
        <li key={d.id}>
          <Link href={`/admin/entreprise/diagnostics/${d.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-[#fbf8f3]">
            <span className="min-w-0">
              <span className="block truncate font-semibold text-gray-900">{d.fiche.nom}</span>
              <span className="block truncate text-xs text-gray-500">
                {d.fiche.activite} · {d.fiche.departements.length} département{d.fiche.departements.length > 1 ? 's' : ''} · reçue le {date(d.created_at)}
              </span>
            </span>
            <span className={`flex-shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${TON[d.statut] ?? TON.clos}`}>
              {LIBELLES_STATUT[d.statut]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
