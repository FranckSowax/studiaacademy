export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { TeacherLayoutShell } from '@/components/teacher/TeacherLayoutShell'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { menuFormateur } from '@/lib/formateur/acces-regles'
import { lireMesNotifications } from '@/lib/formateur/notifications'

export default async function ProfesseurLayout({ children }: { children: React.ReactNode }) {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')

  const menu = menuFormateur(acces)
  // Le compteur n'est lu que pour un formateur : lui seul a l'entrée Notifications.
  const nonLues = acces.formateur ? (await lireMesNotifications()).nonLues : 0

  return (
    <TeacherLayoutShell menu={menu} nonLues={nonLues}>
      {children}
    </TeacherLayoutShell>
  )
}
