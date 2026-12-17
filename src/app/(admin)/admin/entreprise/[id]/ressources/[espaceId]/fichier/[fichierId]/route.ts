import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth/require-admin'
import { espaceDeLEntreprise, urlFichier } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /admin/entreprise/[id]/ressources/[espaceId]/fichier/[fichierId] —
 * téléchargement depuis l'aperçu admin, espace publié ou non. Admin uniquement.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; espaceId: string; fichierId: string }> }) {
  await requireAdmin()
  const { id, espaceId, fichierId } = await params
  const admin = createAdminClient()
  const espace = await espaceDeLEntreprise(admin, id, espaceId)
  const url = espace ? await urlFichier(admin, espace.id, fichierId) : null
  if (!url) return new NextResponse('Fichier indisponible.', { status: 404 })
  return NextResponse.redirect(url, { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
}
