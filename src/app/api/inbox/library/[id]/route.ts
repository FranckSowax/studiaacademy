import { NextRequest, NextResponse } from 'next/server'
import { MEDIA_CAPTION_MAX } from '@/lib/diffusion/rules'
import { readMedia, saveMedia } from '@/lib/diffusion/runner'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { deleteLibraryItem, updateLibraryItem } from '@/lib/inbox/library'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const texte = (v: unknown) => (typeof v === 'string' ? v : v === null ? null : undefined)

/** Modifie un fichier : { filename?, caption? }. Met aussi à jour son annonce de diffusion s'il en a une. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getInboxIdentity())) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Fichier introuvable' }, { status: 404 })
  const input = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const item = await updateLibraryItem(id.toLowerCase(), { filename: texte(input.filename), caption: texte(input.caption) })
  if (!item) return NextResponse.json({ error: 'Fichier introuvable' }, { status: 404 })

  const admin = createAdminClient()
  const annonces = await readMedia(admin)
  if (annonces.some((m) => m.id === item.id)) {
    await saveMedia(
      admin,
      annonces.map((m) =>
        m.id === item.id
          ? {
              ...m,
              title: input.filename !== undefined ? (item.filename ?? m.title).slice(0, 80) : m.title,
              caption: input.caption !== undefined ? (item.caption ?? '').slice(0, MEDIA_CAPTION_MAX) : m.caption,
            }
          : m,
      ),
    )
  }
  return NextResponse.json({ item })
}

/** Supprime définitivement un fichier, et le retire des annonces de la diffusion. */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getInboxIdentity())) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const { id } = await params
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Fichier introuvable' }, { status: 404 })
  const admin = createAdminClient()
  const annonces = await readMedia(admin)
  if (annonces.some((m) => m.id === id.toLowerCase())) {
    const erreur = await saveMedia(admin, annonces.filter((m) => m.id !== id.toLowerCase()))
    if (erreur) return NextResponse.json({ error: 'Retrait de la diffusion impossible.' }, { status: 500 })
  }
  try {
    if (!(await deleteLibraryItem(id.toLowerCase()))) return NextResponse.json({ error: 'Fichier introuvable' }, { status: 404 })
  } catch {
    return NextResponse.json({ error: 'Suppression impossible' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
