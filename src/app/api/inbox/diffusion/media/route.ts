import { NextRequest, NextResponse } from 'next/server'
import { MAX_MEDIA_ITEMS, MEDIA_CAPTION_MAX, type MediaItem } from '@/lib/diffusion/rules'
import { readMedia, saveMedia } from '@/lib/diffusion/runner'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { listLibrary } from '@/lib/inbox/library'
import { createAdminClient } from '@/lib/supabase/admin'

// Médiathèque de la diffusion : la liste des annonces (fichier de la médiathèque de la
// messagerie + titre + légende + actif). Le fichier lui-même est d'abord téléversé par
// /api/inbox/library ; cette route ne gère que la liste, partagée par toutes les campagnes.

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const denied = () => NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined)

async function body(request: NextRequest): Promise<Record<string, unknown>> {
  return ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
}

/** Annonces de la diffusion + fichiers image / vidéo de la médiathèque, pour en choisir. */
export async function GET() {
  if (!(await getInboxIdentity())) return denied()
  const [items, library] = await Promise.all([readMedia(createAdminClient()), listLibrary(120).catch(() => [])])
  return NextResponse.json({ items, library: library.filter((f) => f.kind === 'image' || f.kind === 'video') })
}

/** Ajoute un fichier de la médiathèque : { id, title?, caption? }. */
export async function POST(request: NextRequest) {
  if (!(await getInboxIdentity())) return denied()
  const input = await body(request)
  const id = typeof input.id === 'string' && UUID_RE.test(input.id) ? input.id.toLowerCase() : null
  if (!id) return NextResponse.json({ error: 'Fichier invalide.' }, { status: 400 })
  const admin = createAdminClient()
  const { data: file } = await admin.from('wa_media_library').select('id, mime, filename, caption').eq('id', id).maybeSingle()
  const mime = String(file?.mime ?? '')
  if (!file || !(mime.startsWith('image/') || mime.startsWith('video/'))) {
    return NextResponse.json({ error: 'Seules les photos et les vidéos de la médiathèque peuvent être diffusées.' }, { status: 400 })
  }
  const items = await readMedia(admin)
  if (items.some((m) => m.id === id)) return NextResponse.json({ error: 'Ce fichier est déjà dans les annonces.' }, { status: 409 })
  if (items.length >= MAX_MEDIA_ITEMS) {
    return NextResponse.json({ error: `La médiathèque de diffusion est pleine (${MAX_MEDIA_ITEMS} annonces) : retirez-en une d'abord.` }, { status: 409 })
  }
  const item: MediaItem = {
    id,
    kind: mime.startsWith('video/') ? 'video' : 'image',
    title: text(input.title, 80) || String(file.filename ?? '').slice(0, 80),
    caption: text(input.caption, MEDIA_CAPTION_MAX) ?? String(file.caption ?? '').slice(0, MEDIA_CAPTION_MAX),
    active: true,
    created_at: new Date().toISOString(),
  }
  const error = await saveMedia(admin, [...items, item])
  if (error) return NextResponse.json({ error: 'Enregistrement impossible.' }, { status: 500 })
  return NextResponse.json({ items: await readMedia(admin) })
}

/** Modifie une annonce : { id, title?, caption?, active? }. */
export async function PATCH(request: NextRequest) {
  if (!(await getInboxIdentity())) return denied()
  const input = await body(request)
  const admin = createAdminClient()
  const items = await readMedia(admin)
  const found = items.find((m) => m.id === input.id)
  if (!found) return NextResponse.json({ error: 'Annonce introuvable.' }, { status: 404 })
  const next = items.map((m) =>
    m.id === found.id
      ? {
          ...m,
          title: text(input.title, 80) ?? m.title,
          caption: text(input.caption, MEDIA_CAPTION_MAX) ?? m.caption,
          active: typeof input.active === 'boolean' ? input.active : m.active,
        }
      : m,
  )
  const error = await saveMedia(admin, next)
  if (error) return NextResponse.json({ error: 'Enregistrement impossible.' }, { status: 500 })
  return NextResponse.json({ items: await readMedia(admin) })
}

/** Retire une annonce de la diffusion : { id }. Le fichier reste dans la médiathèque. */
export async function DELETE(request: NextRequest) {
  if (!(await getInboxIdentity())) return denied()
  const input = await body(request)
  const admin = createAdminClient()
  const items = await readMedia(admin)
  const error = await saveMedia(admin, items.filter((m) => m.id !== input.id))
  if (error) return NextResponse.json({ error: 'Enregistrement impossible.' }, { status: 500 })
  return NextResponse.json({ items: await readMedia(admin) })
}
