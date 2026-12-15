import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getAppConfig } from '@/lib/config/app-config'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { MediathequeBoard } from '@/components/inbox/MediathequeBoard'

export const dynamic = 'force-dynamic'

export function generateMetadata(): Metadata {
  return { title: `Médiathèque — ${getAppConfig().brand.name}`, robots: { index: false } }
}

/** Médiathèque : tous les fichiers de la messagerie, dont ceux de l'agent marketing (Maya). */
export default async function MediathequePage() {
  if (!(await getInboxIdentity())) redirect('/equipe/connexion?next=/messagerie/mediatheque')
  return <MediathequeBoard />
}
