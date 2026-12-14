import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { validationChatId } from '@/lib/marketing/agent'
import { mediaKindForMime, readLibraryFile } from '@/lib/inbox/library'
import { sendMediaToChat, sendTextToChat } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * POST /api/agent/marketing/message — { texte?, media_ids?: [uuid], legende? }.
 * Envoie un message (et des médias de la bibliothèque) dans la discussion de validation
 * (le groupe marketing) : présentation du vote, aperçus du jour. Ne publie rien ailleurs.
 */
export async function POST(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const chatId = validationChatId()
  if (!chatId) return json({ error: 'Discussion de validation non configurée.' }, 500)
  const corps = (await corpsJson(request)) as Record<string, unknown> | null
  const texte = typeof corps?.texte === 'string' ? corps.texte.trim().slice(0, 4096) : ''
  const legende = typeof corps?.legende === 'string' ? corps.legende.trim().slice(0, 1024) : undefined
  const medias = Array.isArray(corps?.media_ids) ? corps.media_ids.filter((m): m is string => typeof m === 'string' && UUID_RE.test(m)).slice(0, 10) : []
  if (!texte && medias.length === 0) return json({ error: 'Champ « texte » ou « media_ids » attendu.' }, 400)
  try {
    for (const id of medias) {
      const f = await readLibraryFile(id)
      if (!f) return json({ error: `Média introuvable : ${id}` }, 404)
      await sendMediaToChat(chatId, mediaKindForMime(f.mime), { mimetype: f.mime, filename: f.filename, base64: Buffer.from(f.bytes).toString('base64') }, legende)
    }
    if (texte) await sendTextToChat(chatId, texte)
    return json({ ok: true, chat: chatId.endsWith('@g.us') ? 'groupe' : 'contact', medias: medias.length })
  } catch (e) {
    return json({ error: `WhatsApp : ${String((e as Error).message).slice(0, 200)}` }, 502)
  }
}
