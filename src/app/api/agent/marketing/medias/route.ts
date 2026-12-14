import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { MAX_MEDIA_ITEMS, MEDIA_CAPTION_MAX, type MediaItem } from '@/lib/diffusion/rules'
import { readMedia, saveMedia } from '@/lib/diffusion/runner'
import { addToLibrary, LibraryUploadError } from '@/lib/inbox/library'
import { IDENTITE_AGENT } from '@/lib/marketing/agent'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/** GET /api/agent/marketing/medias — annonces de la diffusion (médias déjà importés). */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  return json({ medias: await readMedia(createAdminClient()) })
}

/**
 * POST /api/agent/marketing/medias — multipart : file (JPEG, PNG, WebP ou MP4, 16 Mo max), titre?, legende?.
 * Ajoute le fichier à la médiathèque de la messagerie et à la liste des annonces de la diffusion,
 * INACTIF : il ne part dans une campagne qu'une fois la publication validée et la campagne activée.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) return json({ error: 'Champ « file » attendu (multipart).' }, 400)
  const legende = String(form?.get('legende') ?? '').trim().slice(0, MEDIA_CAPTION_MAX)
  const titre = String(form?.get('titre') ?? '').trim().slice(0, 80)
  let item
  try {
    item = await addToLibrary(file, legende || null, IDENTITE_AGENT)
  } catch (e) {
    return json({ error: e instanceof LibraryUploadError ? e.message : 'Téléversement impossible.' }, e instanceof LibraryUploadError ? 400 : 500)
  }
  if (item.kind === 'document') return json({ id: item.id, diffusion: false, error: 'Un PDF ne peut pas être diffusé.' }, 201)
  const admin = createAdminClient()
  const medias = await readMedia(admin)
  if (medias.length >= MAX_MEDIA_ITEMS) return json({ id: item.id, diffusion: false, error: `Annonces pleines (${MAX_MEDIA_ITEMS}) : retirer une annonce dans la diffusion.` }, 201)
  const annonce: MediaItem = { id: item.id, kind: item.kind, title: titre || item.filename || 'Studia Academy', caption: legende, active: false, created_at: new Date().toISOString() }
  const err = await saveMedia(admin, [...medias, annonce])
  return json({ id: item.id, kind: item.kind, diffusion: !err, ...(err ? { error: err } : {}) }, 201)
}
