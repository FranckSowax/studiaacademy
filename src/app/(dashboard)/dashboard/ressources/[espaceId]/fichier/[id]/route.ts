import { NextResponse } from 'next/server'
import { lireEspaceDuCompte, urlFichier } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /dashboard/ressources/[espaceId]/fichier/[id] — réservé aux participants de la session. */
export async function GET(_request: Request, { params }: { params: Promise<{ espaceId: string; id: string }> }) {
  const { espaceId, id } = await params
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return new NextResponse('Connexion requise.', { status: 401 })
  const admin = createAdminClient()
  const espace = await lireEspaceDuCompte(admin, espaceId, data.user.id)
  const url = espace ? await urlFichier(admin, espace.id, id) : null
  if (!url) return new NextResponse('Fichier indisponible.', { status: 404 })
  return NextResponse.redirect(url, { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
}
