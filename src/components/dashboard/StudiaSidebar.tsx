'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Home,
  BookOpen,
  Trophy,
  Target,
  BarChart3,
  Award,
  FileText,
  Bell,
  Settings,
  Menu,
  LogOut,
  Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'

interface MenuItem {
  id: string
  icon: React.ElementType
  label: string
  href: string
  badge?: string | number | null
}

const menuItems: MenuItem[] = [
  { id: 'overview', icon: Home, label: "Vue d'ensemble", href: '/dashboard', badge: null },
  { id: 'documents', icon: FileText, label: 'Mes documents', href: '/dashboard/documents', badge: null },
  { id: 'lessons', icon: BookOpen, label: 'Mes Formations', href: '/dashboard/courses', badge: null },
  { id: 'suivi', icon: Target, label: 'Mon suivi', href: '/dashboard/suivi', badge: null },
  { id: 'leaderboard', icon: Trophy, label: 'Classement', href: '/dashboard/leaderboard', badge: null },
  { id: 'skills', icon: BarChart3, label: 'Compétences', href: '/dashboard/skills', badge: null },
  { id: 'certificates', icon: Award, label: 'Certificats', href: '/dashboard/certificates', badge: null },
  { id: 'notifications', icon: Bell, label: 'Notifications', href: '/dashboard/notifications', badge: null },
  { id: 'settings', icon: Settings, label: 'Paramètres', href: '/dashboard/settings', badge: null },
]

interface StudiaSidebarProps {
  className?: string
  defaultOpen?: boolean
  onNavigate?: () => void
}

export function StudiaSidebar({ className, defaultOpen = true, onNavigate }: StudiaSidebarProps) {
  const [sidebarOpen, setSidebarOpen] = useState(defaultOpen)
  const [loggingOut, setLoggingOut] = useState(false)
  const pathname = usePathname()
  const router = useRouter()

  const handleLogout = async () => {
    setLoggingOut(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const handleNavClick = () => {
    if (onNavigate) onNavigate()
  }

  const isActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard'
    return pathname.startsWith(href)
  }

  return (
    <aside
      className={cn(
        'bg-[#fbf8f3] p-6 transition-all duration-300 flex flex-col border-r border-[#f0ebe3] sticky top-0 h-screen overflow-hidden',
        sidebarOpen ? 'w-64' : 'w-20',
        className
      )}
    >
      {/* Logo Studia Academy */}
      <Link
        href="/"
        onClick={handleNavClick}
        aria-label="Studia Academy, retour au site"
        className="flex items-center gap-3 mb-10 flex-shrink-0"
      >
        <Image
          src="/logo.png"
          alt="Studia Academy"
          width={40}
          height={40}
          className="w-10 h-10 object-contain"
        />
        {sidebarOpen && (
          <div>
            <span className="text-xl font-bold text-gray-800">Studia</span>
            <span className="text-xl font-light text-[#e97e42]"> Academy</span>
          </div>
        )}
      </Link>

      {/* Menu Navigation (scrollable) */}
      <nav className="flex-1 min-h-0 overflow-y-auto scrollbar-hide">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">
          {sidebarOpen ? 'Menu' : ''}
        </p>
        <ul className="space-y-2">
          {menuItems.map((item) => {
            const active = isActive(item.href)
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={handleNavClick}
                  className={cn(
                    'w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 group relative',
                    active
                      ? 'bg-[#fff7ed] text-[#e97e42]'
                      : 'text-gray-600 hover:bg-[#fff7ed]/50 hover:text-[#e97e42]'
                  )}
                >
                  <item.icon
                    className={cn('w-5 h-5 flex-shrink-0', active && 'text-[#e97e42]')}
                  />
                  {sidebarOpen && (
                    <>
                      <span className="font-medium">{item.label}</span>
                      {item.badge && (
                        <span
                          className={cn(
                            'ml-auto text-xs px-2 py-0.5 rounded-full',
                            typeof item.badge === 'number'
                              ? 'bg-red-500 text-white'
                              : 'bg-gradient-to-r from-[#e97e42] to-[#d56a2e] text-white'
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                  {active && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-gradient-to-b from-[#e97e42] to-[#d56a2e] rounded-r-full" />
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Bas de sidebar — épinglé */}
      <div className="flex-shrink-0 flex flex-col">
      {/* Retour au site public (la session reste ouverte) */}
      <Link
        href="/"
        onClick={handleNavClick}
        aria-label="Retour au site"
        title={sidebarOpen ? undefined : 'Retour au site'}
        className={cn(
          'mt-4 w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 text-gray-600 hover:bg-[#fff7ed] hover:text-[#e97e42]',
          !sidebarOpen && 'justify-center'
        )}
      >
        <ArrowLeft className="w-5 h-5 flex-shrink-0" />
        {sidebarOpen && <span className="font-medium">Retour au site</span>}
      </Link>

      {/* Déconnexion */}
      <button
        onClick={handleLogout}
        disabled={loggingOut}
        className={cn(
          'mt-1 w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 text-gray-600 hover:bg-red-50 hover:text-red-600',
          !sidebarOpen && 'justify-center'
        )}
      >
        {loggingOut ? (
          <Loader2 className="w-5 h-5 flex-shrink-0 animate-spin" />
        ) : (
          <LogOut className="w-5 h-5 flex-shrink-0" />
        )}
        {sidebarOpen && <span className="font-medium">Déconnexion</span>}
      </button>

      {/* Toggle Sidebar */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="mt-2 p-2 rounded-xl hover:bg-[#fff7ed] text-gray-400 hover:text-[#e97e42] transition-colors self-center"
      >
        <Menu className="w-5 h-5" />
      </button>
      </div>
    </aside>
  )
}
