export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { ArrowLeft, Plus } from 'lucide-react'
import { DiagnosticsList } from '@/components/admin/DiagnosticsList'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireDiagnostics } from '@/lib/diagnostic-ia/lecture'
import { createAdminClient } from '@/lib/supabase/admin'

/** Admin — demandes de diagnostic IA. */
export default async function AdminDiagnosticsPage() {
  await requireAdmin()
  const diagnostics = await lireDiagnostics(createAdminClient())
  return (
    <div className="space-y-6">
      <Link href="/admin/entreprise" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Entreprises
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Diagnostics IA</h1>
        <Link
          href="/admin/entreprise/diagnostics/nouveau"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#e97e42] px-4 text-sm font-semibold text-white hover:bg-[#d56f37]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />Diagnostic de prospection
        </Link>
      </div>
      <DiagnosticsList diagnostics={diagnostics} />
    </div>
  )
}
