import { NextResponse } from 'next/server'
import { canAccessAdmin } from '@/lib/collaborators/roles'
import { getStaffContext } from '@/lib/auth/staff'
import { BUCKET_DEPOTS } from '@/lib/formateur/depots-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** GET — télécharge un support déposé par un formateur (admin seulement), par un lien d'une minute. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaffContext()
  if (!staff || !canAccessAdmin(staff.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ error: 'Document introuvable' }, { status: 404 })
  const admin = createAdminClient()
  const { data } = await admin.from('formateur_depot_documents').select('chemin, nom').eq('id', id).eq('recu', true).maybeSingle()
  if (!data) return NextResponse.json({ error: 'Document introuvable' }, { status: 404 })
  // WHY: toujours en téléchargement, jamais affiché : le fichier vient d'un inconnu.
  const { data: lien } = await admin.storage.from(BUCKET_DEPOTS).createSignedUrl(data.chemin as string, 60, { download: data.nom as string })
  if (!lien) return NextResponse.json({ error: 'Document indisponible' }, { status: 502 })
  return NextResponse.redirect(lien.signedUrl, { headers: { 'Cache-Control': 'no-store' } })
}
