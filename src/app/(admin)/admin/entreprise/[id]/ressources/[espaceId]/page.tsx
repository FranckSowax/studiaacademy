export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { RessourcesView } from '@/components/entreprise/RessourcesView'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireEspaceAdmin } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Aperçu des ressources — Admin', robots: { index: false, follow: false } }

/**
 * Aperçu admin d'un espace de ressources, tel que le verront les participants.
 * Ne dépend d'aucun lien de partage et s'ouvre même si l'espace n'est pas publié.
 */
export default async function ApercuRessourcesPage({ params }: { params: Promise<{ id: string; espaceId: string }> }) {
  await requireAdmin()
  const { id, espaceId } = await params
  const espace = await lireEspaceAdmin(createAdminClient(), id, espaceId)
  if (!espace) notFound()
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/admin/entreprise/${id}`} className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-gray-700 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Retour au dossier de l’entreprise
      </Link>
      <p role="status" className={`rounded-xl border p-3 text-sm font-medium ${espace.publie ? 'border-gray-200 bg-white text-gray-700' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
        {espace.publie ? 'Aperçu admin — espace publié' : 'Aperçu admin — espace non publié'}
      </p>
      {/* Le layout admin a déjà son <main> : la vue est rendue « intégrée ». */}
      <RessourcesView integre espace={espace} baseFichier={`/admin/entreprise/${id}/ressources/${espaceId}/fichier`} />
    </div>
  )
}
