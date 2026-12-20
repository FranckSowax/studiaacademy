'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  LayoutDashboard,
  Users,
  Briefcase,
  AlertTriangle,
  Settings,
  GraduationCap,
  MapPin,
  Inbox,
  FlaskConical,
  Building2,
  MessageCircle,
  Megaphone,
  Smartphone,
  UserCog,
  GalleryHorizontalEnd,
  Radio,
  Wallet,
  Gift,
  Presentation,
  Images,
  Trophy,
} from 'lucide-react'
import { InboxNavBadge } from '@/components/inbox/InboxNavBadge'
import { OuvrirStudiaLiveButton } from '@/components/studia-live/OuvrirStudiaLiveButton'

interface AdminSidebarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Messages de formateurs non lus, lus côté serveur par le layout ; pastille de l'entrée Formateurs. */
  formateursNonLus?: number
  /** Icônes seules (messagerie : la place va aux conversations). Les libellés restent lus par les lecteurs d'écran. */
  collapsed?: boolean
}

export function AdminSidebar({ className, formateursNonLus = 0, collapsed = false }: AdminSidebarProps) {
  const pathname = usePathname()

  const sidebarItems = [
    {
      title: 'Vue d\'ensemble',
      href: '/admin',
      icon: LayoutDashboard,
    },
    {
      title: 'Page d\'accueil',
      href: '/admin/accueil',
      icon: GalleryHorizontalEnd,
    },
    {
      title: 'Utilisateurs',
      href: '/admin/users',
      icon: Users,
    },
    {
      title: 'Services',
      href: '/admin/services',
      icon: Briefcase,
    },
    {
      title: 'Messagerie',
      href: '/messagerie',
      icon: MessageCircle,
    },
    {
      title: 'Diffusion',
      href: '/messagerie/diffusion',
      icon: Megaphone,
    },
    {
      title: 'Médiathèque',
      href: '/messagerie/mediatheque',
      icon: Images,
    },
    {
      title: 'Connexion WhatsApp',
      href: '/admin/whatsapp',
      icon: Smartphone,
    },
    {
      title: 'Collaborateurs',
      href: '/admin/collaborateurs',
      icon: UserCog,
    },
    {
      title: 'Formateurs',
      href: '/admin/formateurs',
      icon: Presentation,
    },
    {
      title: 'Formations en ligne',
      href: '/admin/formations',
      icon: GraduationCap,
    },
    {
      title: 'Inscriptions',
      href: '/admin/formations/inscriptions',
      icon: Inbox,
    },
    {
      title: 'Paiements',
      href: '/admin/paiements',
      icon: Wallet,
    },
    {
      title: 'Cadeaux',
      href: '/admin/cadeaux',
      icon: Gift,
    },
    {
      title: 'Événements',
      href: '/admin/evenements',
      icon: MapPin,
    },
    {
      title: 'Sessions Studia Live',
      href: '/admin/studia-live',
      icon: Radio,
    },
    {
      title: 'Concours',
      href: '/admin/concours',
      icon: Trophy,
    },
    {
      title: 'Entreprise',
      href: '/admin/entreprise',
      icon: Building2,
    },
    {
      title: 'Studia Labs',
      href: '/admin/labs',
      icon: FlaskConical,
    },
    {
      title: 'Signalements',
      href: '/admin/reports',
      icon: AlertTriangle,
    },
    {
      title: 'Paramètres',
      href: '/admin/settings',
      icon: Settings,
    },
  ]

  return (
    <div className={cn("pb-12 h-screen border-r bg-background", className)}>
      <div className="space-y-4 py-4">
        <div className={cn('py-2', collapsed ? 'px-2' : 'px-3')}>
          {!collapsed && (
            <>
              <h2 className="mb-2 px-4 text-lg font-semibold tracking-tight text-red-600">
                Administration
              </h2>
              <OuvrirStudiaLiveButton className="mb-3 px-1" />
            </>
          )}
          <div className="space-y-1">
            {sidebarItems.map((item) => (
              <Button
                key={item.href}
                variant={pathname === item.href ? "secondary" : "ghost"}
                className={cn('w-full', collapsed ? 'relative justify-center px-0' : 'justify-start')}
                asChild
              >
                <Link href={item.href} title={collapsed ? item.title : undefined} aria-label={collapsed ? item.title : undefined}>
                  <item.icon className={cn('h-4 w-4', !collapsed && 'mr-2')} />
                  {!collapsed && item.title}
                  {item.href === '/messagerie' &&
                    (collapsed ? (
                      <span className="absolute right-0 top-0 scale-75">
                        <InboxNavBadge />
                      </span>
                    ) : (
                      <InboxNavBadge />
                    ))}
                  {collapsed && item.href === '/admin/formateurs' && formateursNonLus > 0 && (
                    <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[#e97e42]" aria-hidden />
                  )}
                  {!collapsed && item.href === '/admin/formateurs' && formateursNonLus > 0 && (
                    <span
                      className="ml-auto rounded-full bg-[#e97e42] px-1.5 text-[11px] font-semibold text-white"
                      aria-label={`${formateursNonLus} messages de formateurs non lus`}
                    >
                      {formateursNonLus > 99 ? '99+' : formateursNonLus}
                    </span>
                  )}
                </Link>
              </Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
