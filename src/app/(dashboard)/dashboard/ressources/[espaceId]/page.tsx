export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { RessourcesView } from '@/components/entreprise/RessourcesView'
import { lireEspaceDuCompte } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Mes ressources de formation — Studia Academy', robots: { index: false, follow: false } }

/** Espace de ressources d'une session suivie par le compte connecté. */
export default async function MesRessourcesPage({ params }: { params: Promise<{ espaceId: string }> }) {
  const { espaceId } = await params
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/login')
  const espace = await lireEspaceDuCompte(createAdminClient(), espaceId, data.user.id)
  if (!espace) notFound()
  return <RessourcesView integre espace={espace} baseFichier={`/dashboard/ressources/${espaceId}/fichier`} />
}
