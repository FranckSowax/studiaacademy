'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Images, Megaphone, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { InboxNavBadge } from './InboxNavBadge'

const ITEMS = [
  { title: 'Messagerie', href: '/messagerie', icon: MessageCircle },
  { title: 'Diffusion', href: '/messagerie/diffusion', icon: Megaphone },
  { title: 'Médiathèque', href: '/messagerie/mediatheque', icon: Images },
] as const

/**
 * Barre latérale des agents messagerie (sans accès à /admin) : Messagerie, Diffusion et Médiathèque.
 * Icônes seules sur mobile, libellés à partir de md.
 */
export function AgentSidebar() {
  const pathname = usePathname()
  return (
    <nav
      aria-label="Espace messagerie"
      className="flex w-14 shrink-0 flex-col gap-1 border-r bg-white p-2 dark:bg-slate-900 md:w-56"
    >
      {ITEMS.map((item) => {
        const active = pathname === item.href
        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.title}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
            )}
          >
            <item.icon className="size-4 shrink-0" />
            <span className="hidden md:inline">{item.title}</span>
            {item.href === '/messagerie' && (
              <span className="hidden md:ml-auto md:inline-flex">
                <InboxNavBadge />
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
