// ============================================
// Aperçu des liens envoyés depuis la messagerie (serveur uniquement)
// ============================================
// WHY: WAHA tourne avec le moteur WEBJS, qui n'ajoute pas l'image de la page
// aux liens envoyés par /api/sendText (et /api/send/link-custom-preview
// n'existe pas sur ce moteur). On récupère donc nous-mêmes l'image de
// partage de la page (og:image) pour l'envoyer en photo, le message en légende.

import { safeFetch } from '@/lib/security/safe-fetch'
import { sniffMime } from './library'

/** Légende WhatsApp au-delà de laquelle on garde l'envoi en texte simple. */
export const MAX_PREVIEW_CAPTION_LENGTH = 1024

const PAGE_MAX_BYTES = 1024 * 1024
const IMAGE_MAX_BYTES = 5 * 1024 * 1024
const FETCH_TIMEOUT_MS = 6_000
const USER_AGENT = 'Mozilla/5.0 (compatible; StudiaAcademyBot/1.0; +https://www.studia.academy)'
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const IMAGE_META_KEYS = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']

export interface LinkPreviewImage {
  mimetype: string
  filename: string
  base64: string
}

/**
 * Première adresse http(s) d'un texte, sans la ponctuation qui la suit.
 *
 * @example
 * firstUrl('Voici le lien : https://www.studia.academy/formations.') // 'https://www.studia.academy/formations'
 */
export function firstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"'«»]+/i)
  if (!match) return null
  return match[0].replace(/[.,;:!?)\]}]+$/, '')
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

/**
 * Adresse absolue de l'image de partage d'une page (og:image, puis
 * twitter:image), ou null si la page n'en déclare pas.
 *
 * @example
 * extractPreviewImageUrl('<meta property="og:image" content="/cover.jpg">', 'https://a.com/x')
 * // 'https://a.com/cover.jpg'
 */
export function extractPreviewImageUrl(html: string, pageUrl: string): string | null {
  const found = new Map<string, string>()
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => {
      const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))
      return m ? (m[1] ?? m[2]) : undefined
    }
    const key = (attr('property') ?? attr('name'))?.trim().toLowerCase()
    const content = attr('content')?.trim()
    if (key && content && !found.has(key)) found.set(key, content)
  }
  for (const key of IMAGE_META_KEYS) {
    const value = found.get(key)
    if (!value) continue
    try {
      const url = new URL(decodeEntities(value), pageUrl)
      if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString()
    } catch {
      // adresse illisible : on essaie la balise suivante
    }
  }
  return null
}

/**
 * Image de partage du premier lien d'un message, prête pour WAHA
 * (base64). Ne lève jamais : null si le message n'a pas de lien, s'il est
 * trop long pour une légende, ou si la page ou l'image est inaccessible.
 *
 * @example
 * const image = await fetchLinkPreviewImage('Inscrivez-vous : https://www.studia.academy/formations')
 * if (image) await sendMediaToChat(chatId, 'image', image, texte)
 */
export async function fetchLinkPreviewImage(text: string): Promise<LinkPreviewImage | null> {
  if (text.length > MAX_PREVIEW_CAPTION_LENGTH) return null
  const pageUrl = firstUrl(text)
  if (!pageUrl) return null
  try {
    const page = await safeFetch(pageUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: PAGE_MAX_BYTES,
    })
    if (!page.ok || !(page.contentType ?? '').includes('html')) return null

    const imageUrl = extractPreviewImageUrl(page.text(), pageUrl)
    if (!imageUrl) return null

    const image = await safeFetch(imageUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/*' },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: IMAGE_MAX_BYTES,
    })
    if (!image.ok || image.bytes.length === 0) return null
    const mime = sniffMime(image.bytes)
    if (!mime || !IMAGE_MIMES.has(mime)) return null
    return {
      mimetype: mime,
      filename: `apercu.${mime.split('/')[1].replace('jpeg', 'jpg')}`,
      base64: Buffer.from(image.bytes).toString('base64'),
    }
  } catch {
    return null
  }
}
