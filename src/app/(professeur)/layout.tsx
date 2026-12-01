export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { TeacherLayoutShell } from '@/components/teacher/TeacherLayoutShell'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { menuFormateur, type CompteursMenu } from '@/lib/formateur/acces-regles'
import { nonLusPourFormateur } from '@/lib/formateur/messages'
import { lireMesNotifications } from '@/lib/formateur/notifications'

export default async function ProfesseurLayout({ children }: { children: React.ReactNode }) {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')

  const menu = menuFormateur(acces)
  // Les compteurs ne sont lus que pour un formateur : lui seul a les entrées Notifications et Messages.
  let compteurs: CompteursMenu = {}
  if (acces.formateur && acces.fiche) {
    const [notifications, messages] = await Promise.all([lireMesNotifications(), nonLusPourFormateur(acces.fiche.collaboratorId)])
    compteurs = { notifications: notifications.nonLues, messages }
  }

  return (
    <TeacherLayoutShell menu={menu} compteurs={compteurs}>
      {children}
    </TeacherLayoutShell>
  )
}
