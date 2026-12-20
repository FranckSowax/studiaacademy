'use client'

import { useState } from 'react'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AdminSidebar } from '@/components/layout/admin-sidebar'

/**
 * Barre d'administration de la messagerie. Repliée en icônes à chaque arrivée :
 * la largeur va à la liste, au fil et au copilote. Un bouton la déplie.
 * Sous md elle est masquée : le menu de l'en-tête la remplace.
 */
export function InboxAdminAside({ formateursNonLus }: { formateursNonLus: number }) {
  const [open, setOpen] = useState(false)
  const Toggle = open ? PanelLeftClose : PanelLeftOpen
  const label = open ? 'Replier le menu' : 'Déplier le menu'
  return (
    <aside
      aria-label="Administration"
      className={cn('hidden shrink-0 overflow-y-auto border-r bg-background md:block', open ? 'w-64' : 'w-14')}
    >
      <div className={cn('flex pt-2', open ? 'justify-end px-3' : 'justify-center')}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={label}
          title={label}
          className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800"
        >
          <Toggle className="size-4" />
        </button>
      </div>
      <AdminSidebar className="h-auto border-none pb-4" formateursNonLus={formateursNonLus} collapsed={!open} />
    </aside>
  )
}
