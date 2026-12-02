import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getAppConfig } from '@/lib/config/app-config'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { DiffusionBoard } from '@/components/inbox/DiffusionBoard'

export const dynamic = 'force-dynamic'

export function generateMetadata(): Metadata {
  return { title: `Diffusion — ${getAppConfig().brand.name}`, robots: { index: false } }
}

/** Campagnes de diffusion : agents messagerie et admins (le layout vérifie aussi). */
export default async function DiffusionPage() {
  if (!(await getInboxIdentity())) redirect('/equipe/connexion?next=/messagerie/diffusion')
  return <DiffusionBoard />
}
