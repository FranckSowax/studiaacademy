import { redirect } from 'next/navigation'

/** Ancienne adresse des ressources : elles font maintenant partie de « Mon suivi ». */
export default async function MesRessourcesPage({ params }: { params: Promise<{ espaceId: string }> }) {
  const { espaceId } = await params
  redirect(`/dashboard/suivi/${encodeURIComponent(espaceId)}`)
}
