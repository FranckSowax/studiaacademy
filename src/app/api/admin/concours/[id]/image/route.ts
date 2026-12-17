import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { ImageConcoursError, stockerImageConcours } from '@/lib/concours/images'
import { IMAGE_TYPES } from '@/lib/concours/regles'
import { origineAutorisee } from '@/lib/http/origine'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const refus = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status })

/**
 * POST /api/admin/concours/[id]/image — téléverse l'affiche ou le logo d'une fiche
 * (multipart : `fichier`, `type` affiche | logo, `page` facultative). Admin uniquement.
 * WHY: une route plutôt qu'une action serveur, dont le corps est limité à 1 Mo.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!origineAutorisee(request)) return refus('Origine refusée.', 403)
  if (!UUID.test(id)) return refus('Fiche introuvable.', 404)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return refus('Envoi trop lourd ou interrompu. 3 Mo au plus.', 413)
  }
  const fichier = form.get('fichier')
  const type = String(form.get('type') ?? '')
  if (!(fichier instanceof File) || fichier.size === 0) return refus('Choisissez une image.', 400)
  if (!(IMAGE_TYPES as readonly string[]).includes(type)) return refus('Type d’image invalide.', 400)
  const page =
    String(form.get('page') ?? '')
      .trim()
      .slice(0, 500) || null

  const db = createAdminClient()
  const { data } = await db.from('concours').select('id, slug').eq('id', id).maybeSingle()
  if (!data) return refus('Fiche introuvable.', 404)
  try {
    await stockerImageConcours(
      db,
      data as { id: string; slug: string },
      new Uint8Array(await fichier.arrayBuffer()),
      type as 'affiche' | 'logo',
      {
        origine: null,
        page,
      },
    )
  } catch (e) {
    return refus(e instanceof ImageConcoursError ? e.message : 'Téléversement impossible.', 400)
  }
  revalidatePath('/admin/concours')
  revalidatePath('/concours', 'layout')
  revalidatePath('/')
  return NextResponse.json({ ok: true })
}
