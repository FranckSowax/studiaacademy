export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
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
      <h1 className="font-heading text-2xl font-extrabold text-gray-900">Diagnostics IA</h1>
      <DiagnosticsList diagnostics={diagnostics} />
    </div>
  )
}
