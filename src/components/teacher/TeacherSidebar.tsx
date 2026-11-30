'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  FileCheck,
  Users,
  GraduationCap,
  ArrowLeft,
  Bell,
  CalendarDays,
  Library,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { OuvrirStudiaLiveButton } from '@/components/studia-live/OuvrirStudiaLiveButton'
import type { EntreeMenu, IconeMenu } from '@/lib/formateur/acces-regles'

const ICONES: Record<IconeMenu, typeof LayoutDashboard> = {
  accueil: LayoutDashboard,
  sessions: CalendarDays,
  participants: Users,
  ressources: Library,
  notifications: Bell,
  correction: FileCheck,
  classes: GraduationCap,
}

interface TeacherSidebarProps {
  className?: string
  onNavigate?: () => void
  menu: { principal: EntreeMenu[]; scolaire: EntreeMenu[] }
  /** Notifications non lues, affichées sur l'entrée Notifications. */
  nonLues: number
}

export function TeacherSidebar({ className, onNavigate, menu, nonLues }: TeacherSidebarProps) {
  const pathname = usePathname()

  const isActive = (href: string) => {
    if (href === '/professeur') return pathname === '/professeur'
    return pathname.startsWith(href)
  }

  const ligne = (entree: EntreeMenu) => {
    const active = isActive(entree.href)
    const Icone = ICONES[entree.icone]
    return (
      <li key={entree.href}>
        <Link
          href={entree.href}
          onClick={onNavigate}
          className={cn(
            'w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 relative',
            active
              ? 'bg-[#fff7ed] text-[#e97e42]'
              : 'text-gray-600 hover:bg-[#fff7ed]/50 hover:text-[#e97e42]'
          )}
        >
          <Icone className="w-5 h-5 flex-shrink-0" />
          <span className="font-medium">{entree.label}</span>
          {entree.icone === 'notifications' && nonLues > 0 && (
            <span className="ml-auto rounded-full bg-[#e97e42] px-2 py-0.5 text-xs font-semibold text-white" aria-label={`${nonLues} non lues`}>
              {nonLues > 99 ? '99+' : nonLues}
            </span>
          )}
          {active && (
            <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-gradient-to-b from-[#e97e42] to-[#d56a2e] rounded-r-full" />
          )}
        </Link>
      </li>
    )
  }

  return (
    <aside
      className={cn(
        'bg-[#fbf8f3] min-h-screen p-6 flex flex-col border-r border-[#f0ebe3] sticky top-0 h-screen w-64',
        className
      )}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 mb-2">
        <Image src="/logo.png" alt="Studia Academy" width={40} height={40} className="w-10 h-10 object-contain" />
        <div>
          <span className="text-xl font-bold font-heading text-gray-800">Studia</span>
          <span className="text-xl font-light text-[#e97e42]"> Prof</span>
        </div>
      </div>
      <div className="inline-flex items-center gap-1.5 bg-[#fff7ed] text-[#a84d16] px-2.5 py-1 rounded-full text-xs font-medium mb-8 w-fit">
        <GraduationCap className="w-3 h-3" />
        Espace formateur
      </div>

      <nav className="flex-1">
        <ul className="space-y-2">{menu.principal.map(ligne)}</ul>
        {menu.scolaire.length > 0 && (
          <>
            <p className="mt-6 mb-2 px-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Outils scolaires</p>
            <ul className="space-y-2">{menu.scolaire.map(ligne)}</ul>
          </>
        )}
      </nav>

      {/* Visible seulement pour un compte autorisé (cf. peutEntrerCommeFormateur) */}
      <OuvrirStudiaLiveButton className="mt-4" />

      {/* Retour espace étudiant */}
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="mt-4 flex items-center gap-2 px-4 py-3 rounded-xl text-gray-500 hover:bg-white hover:text-gray-700 transition-colors text-sm"
      >
        <ArrowLeft className="w-4 h-4" />
        Espace étudiant
      </Link>
    </aside>
  )
}
