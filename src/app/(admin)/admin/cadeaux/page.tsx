export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/auth/require-admin'
import { AdminCadeaux } from '@/components/cadeaux/AdminCadeaux'
import { lireCadeaux } from '@/lib/cadeaux/admin'

export const metadata: Metadata = { title: 'Cadeaux | Admin Studia Academy' }

export default async function AdminCadeauxPage() {
  // WHY: la page lit les cadeaux avec le service_role : elle vérifie le rôle
  // elle-même, pas seulement le layout.
  await requireAdmin()
  return <AdminCadeaux cadeaux={await lireCadeaux()} />
}
