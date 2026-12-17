import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { MAX_MEDIA_ITEMS, MEDIA_CAPTION_MAX, type MediaItem } from '@/lib/diffusion/rules'
import { readMedia, saveMedia, signMediaUrls } from '@/lib/diffusion/runner'
import { addToLibrary, LIBRARY_MAX_BYTES, LibraryUploadError } from '@/lib/inbox/library'
import { IDENTITE_AGENT, urlImportable } from '@/lib/marketing/agent'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 120

/** GET /api/agent/marketing/medias — annonces de la diffusion (médias déjà importés). */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const admin = createAdminClient()
  const medias = await readMedia(admin)
  // Lien signé temporaire par média : sert aux publications (Instagram via Windsor, Buffer).
  const urls = await signMediaUrls(admin, medias.map((m) => m.id))
  return json({ medias: medias.map((m) => ({ ...m, url: urls.get(m.id) ?? null })) })
}

/** Télécharge un fichier depuis une URL autorisée (50 Mo max) ; null si impossible. */
async function telecharger(u: URL): Promise<File | null> {
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(60_000), redirect: 'error' })
    if (!res.ok) return null
    const taille = Number(res.headers.get('content-length') ?? 0)
    if (taille > LIBRARY_MAX_BYTES) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length > LIBRARY_MAX_BYTES) return null
    const nom = decodeURIComponent(u.pathname.split('/').pop() || 'media').slice(0, 120)
    return new File([bytes], nom, { type: res.headers.get('content-type') ?? 'application/octet-stream' })
  } catch {
    return null
  }
}

/**
 * POST /api/agent/marketing/medias — multipart : file (JPEG, PNG, WebP ou MP4, 50 Mo max ; au-delà de 16 Mo une vidéo ne part que sur Facebook et Instagram), titre?, legende?,
 * ou JSON { url, titre?, legende? } avec une URL https d'un hôte autorisé (Higgsfield, site, Supabase).
 * Ajoute le fichier à la médiathèque de la messagerie et à la liste des annonces de la diffusion,
 * INACTIF : il ne part dans une campagne qu'une fois la publication validée et la campagne activée.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  let file: File | null = null
  let champs: { titre?: unknown; legende?: unknown } = {}
  if ((request.headers.get('content-type') ?? '').includes('application/json')) {
    const corps = ((await request.json().catch(() => null)) ?? {}) as { url?: unknown; titre?: unknown; legende?: unknown }
    const u = urlImportable(corps.url)
    if (!u) return json({ error: '« url » https d’un hôte autorisé attendue (cloudfront.net, higgsfield.ai, studia.academy, supabase.co).' }, 400)
    file = await telecharger(u)
    if (!file) return json({ error: 'Téléchargement impossible (lien expiré, redirection ou fichier de plus de 50 Mo).' }, 400)
    champs = corps
  } else {
    const form = await request.formData().catch(() => null)
    const f = form?.get('file')
    if (!(f instanceof File)) return json({ error: 'Champ « file » (multipart) ou « url » (JSON) attendu.' }, 400)
    file = f
    champs = { titre: form?.get('titre'), legende: form?.get('legende') }
  }
  const legende = String(champs.legende ?? '').trim().slice(0, MEDIA_CAPTION_MAX)
  const titre = String(champs.titre ?? '').trim().slice(0, 80)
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
