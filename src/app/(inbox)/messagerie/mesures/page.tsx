import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getAppConfig } from '@/lib/config/app-config'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { MetricsBoard } from '@/components/inbox/MetricsBoard'

export const dynamic = 'force-dynamic'

export function generateMetadata(): Metadata {
  return { title: `Mesures du copilote — ${getAppConfig().brand.name}`, robots: { index: false } }
}

/** Réservée aux administrateurs (la route API refait la vérification). */
export default async function MesuresPage() {
  if ((await getInboxIdentity())?.role !== 'admin') redirect('/messagerie')
  return <MetricsBoard />
}
