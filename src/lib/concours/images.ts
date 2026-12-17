import type { SupabaseClient } from '@supabase/supabase-js'
import { isIP } from 'node:net'

/**
 * Affiche ou logo d'un concours : téléchargé depuis le site officiel puis copié dans le
 * bucket public « concours-images ». WHY: un lien direct vers le site de l'institution
 * casse ou change sans prévenir ; la copie reste stable et passe par le CDN Supabase.
 */

export const BUCKET_IMAGES = 'concours-images'
export const IMAGE_MAX_OCTETS = 3 * 1024 * 1024
const TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export class ImageConcoursError extends Error {}

/** URL https publique (pas d'IP, pas d'hôte local) ; null sinon. */
export function urlImageAcceptable(brute: unknown): URL | null {
  if (typeof brute !== 'string') return null
  let u: URL
  try {
    u = new URL(brute.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null
  const hote = u.hostname.toLowerCase()
  if (isIP(hote.replace(/^\[|\]$/g, '')) || hote === 'localhost' || !hote.includes('.') || /\.(local|internal|lan)$/.test(hote)) {
    return null
  }
  return u
}

/** Type d'image reconnu par ses premiers octets (le content-type annoncé ne suffit pas). */
export function typeImage(octets: Uint8Array): keyof typeof TYPES | null {
  if (octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff) return 'image/jpeg'
  if (octets[0] === 0x89 && octets[1] === 0x50 && octets[2] === 0x4e && octets[3] === 0x47) return 'image/png'
  const riff = String.fromCharCode(...octets.slice(0, 4))
  const webp = String.fromCharCode(...octets.slice(8, 12))
  if (riff === 'RIFF' && webp === 'WEBP') return 'image/webp'
  return null
}

async function telecharger(u: URL): Promise<{ octets: Uint8Array; mime: string }> {
  // WHY: redirections suivies à la main pour revérifier chaque hôte (pas de rebond vers une IP interne).
  let courante = u
  for (let i = 0; i < 4; i++) {
    const res = await fetch(courante, {
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
      headers: {
        'User-Agent': 'StudiaAcademyBot/1.0 (+https://www.studia.academy)',
        Accept: 'image/*',
      },
    })
    if (res.status >= 300 && res.status < 400) {
      const suivante = urlImageAcceptable(new URL(res.headers.get('location') ?? '', courante).toString())
      if (!suivante) throw new ImageConcoursError('Redirection refusée.')
      courante = suivante
      continue
    }
    if (!res.ok) throw new ImageConcoursError(`Téléchargement refusé (HTTP ${res.status}).`)
    if (Number(res.headers.get('content-length') ?? 0) > IMAGE_MAX_OCTETS) throw new ImageConcoursError('Image de plus de 3 Mo.')
    const octets = new Uint8Array(await res.arrayBuffer())
    if (octets.length > IMAGE_MAX_OCTETS) throw new ImageConcoursError('Image de plus de 3 Mo.')
    const mime = typeImage(octets)
    if (!mime) throw new ImageConcoursError('Format refusé : JPEG, PNG ou WebP attendu.')
    return { octets, mime }
  }
  throw new ImageConcoursError('Trop de redirections.')
}

export interface ImageAImporter {
  url: string
  type: 'affiche' | 'logo'
  page?: string | null
}

/**
 * Copie l'image dans le bucket et l'attache à la fiche. Si la même image d'origine est
 * déjà attachée, ne fait rien (la veille hebdomadaire renvoie souvent la même).
 */
export async function importerImageConcours(
  db: SupabaseClient,
  concours: { id: string; slug: string; image_origine?: string | null },
  image: ImageAImporter,
): Promise<{ image_url: string; deja: boolean }> {
  const source = urlImageAcceptable(image.url)
  if (!source) throw new ImageConcoursError('URL https publique attendue.')
  if (concours.image_origine === source.toString()) {
    const { data } = await db.from('concours').select('image_url').eq('id', concours.id).single()
    const existante = (data as { image_url: string | null } | null)?.image_url
    if (existante) {
      await db
        .from('concours')
        .update({ image_type: image.type, image_page: image.page ?? null })
        .eq('id', concours.id)
      return { image_url: existante, deja: true }
    }
  }
  const { octets } = await telecharger(source)
  return stockerImageConcours(db, concours, octets, image.type, { origine: source.toString(), page: image.page ?? null })
}

/**
 * Enregistre des octets d'image (fichier téléversé depuis l'admin, ou image téléchargée)
 * dans le bucket et l'attache à la fiche. Le format est lu dans les octets.
 */
export async function stockerImageConcours(
  db: SupabaseClient,
  concours: { id: string; slug: string },
  octets: Uint8Array,
  type: 'affiche' | 'logo',
  meta: { origine: string | null; page: string | null },
): Promise<{ image_url: string; deja: boolean }> {
  if (octets.length === 0) throw new ImageConcoursError('Fichier vide.')
  if (octets.length > IMAGE_MAX_OCTETS) throw new ImageConcoursError('Image de plus de 3 Mo.')
  const mime = typeImage(octets)
  if (!mime) throw new ImageConcoursError('Format refusé : JPEG, PNG ou WebP attendu.')
  const chemin = `${concours.slug}/${type}-${Date.now()}.${TYPES[mime]}`
  const { error } = await db.storage.from(BUCKET_IMAGES).upload(chemin, octets, { contentType: mime, upsert: false })
  if (error) throw new ImageConcoursError('Stockage impossible.')
  const image_url = db.storage.from(BUCKET_IMAGES).getPublicUrl(chemin).data.publicUrl
  const { error: errMaj } = await db
    .from('concours')
    .update({
      image_url,
      image_type: type,
      image_origine: meta.origine,
      image_page: meta.page,
    })
    .eq('id', concours.id)
  if (errMaj) throw new ImageConcoursError('Fiche non mise à jour.')
  return { image_url, deja: false }
}

/** Retire l'image d'une fiche (le fichier reste dans le bucket, sans lien). */
export async function retirerImageConcours(db: SupabaseClient, id: string): Promise<boolean> {
  const { error } = await db
    .from('concours')
    .update({
      image_url: null,
      image_type: null,
      image_origine: null,
      image_page: null,
    })
    .eq('id', id)
  return !error
}
