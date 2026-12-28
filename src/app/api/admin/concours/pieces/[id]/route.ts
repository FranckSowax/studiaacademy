import { NextResponse } from 'next/server'
import { getStaffContext } from '@/lib/auth/staff'
import { canAccessAdmin } from '@/lib/collaborators/roles'
import { BUCKET_DOSSIERS } from '@/lib/concours/suivi-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** GET — télécharge la pièce d'un candidat (admin seulement), par un lien d'une minute. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaffContext()
  if (!staff || !canAccessAdmin(staff.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ error: 'Pièce introuvable' }, { status: 404 })
  const admin = createAdminClient()
  const { data } = await admin.from('concours_dossier_pieces').select('chemin, nom_fichier').eq('id', id).maybeSingle()
  if (!data?.chemin) return NextResponse.json({ error: 'Pièce introuvable' }, { status: 404 })
  // WHY: toujours en téléchargement, jamais affiché : le fichier vient du candidat.
  const { data: lien } = await admin.storage.from(BUCKET_DOSSIERS).createSignedUrl(data.chemin as string, 60, { download: (data.nom_fichier as string) || true })
  if (!lien) return NextResponse.json({ error: 'Pièce indisponible' }, { status: 502 })
  return NextResponse.redirect(lien.signedUrl, { headers: { 'Cache-Control': 'no-store' } })
}
