export const dynamic = 'force-dynamic'

import { AdminHeader } from '@/components/layout/admin-header'
import { AdminSidebar } from '@/components/layout/admin-sidebar'
import { requireAdmin } from '@/lib/auth/require-admin'
import { compterDepotsATraiter } from '@/lib/formateur/depots'
import { totalNonLusAdmin } from '@/lib/formateur/messages'

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireAdmin()
  // Pastille « Formateurs » : messages non lus et dépôts à traiter ; 0 si une table manque,
  // le menu ne casse pas avant la migration.
  const [messages, depots] = await Promise.all([totalNonLusAdmin(), compterDepotsATraiter()])
  const formateursNonLus = messages + depots

  return (
    <div className="flex min-h-screen flex-col">
      <AdminHeader formateursNonLus={formateursNonLus} />
      <div className="flex flex-1">
        <aside className="hidden w-64 flex-col border-r bg-background md:flex">
           <AdminSidebar className="h-[calc(100vh-3.5rem)] border-none" formateursNonLus={formateursNonLus} />
        </aside>
        <main className="flex-1 overflow-y-auto p-6 md:p-8 bg-slate-50 dark:bg-slate-950">
            {children}
        </main>
      </div>
    </div>
  )
}
