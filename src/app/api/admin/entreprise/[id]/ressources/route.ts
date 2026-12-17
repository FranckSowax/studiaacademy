import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { espaceDeLEntreprise } from '@/lib/entreprise/ressources-acces'
import { enregistrerRessource } from '@/lib/entreprise/ressources-enregistrement'
import { origineAutorisee } from '@/lib/http/origine'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const sansExtension = (nom: string) => nom.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
const refus = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status })

/**
 * POST /api/admin/entreprise/[id]/ressources — ajoute UNE ressource à un
 * espace (formulaire multipart), avec un fichier facultatif `fichier`.
 * Admin uniquement. Pour plusieurs fichiers, le formulaire envoie une
 * requête par fichier : Next limite la taille du corps des requêtes qui
 * traversent le middleware (experimental.proxyClientMaxBodySize, next.config.ts).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  // Un formulaire d'un autre site ne doit pas pouvoir écrire ici.
  if (!origineAutorisee(request)) return refus('Origine refusée.', 403)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    // Corps coupé par la limite de taille, ou envoi interrompu : le multipart est illisible.
    return refus('Envoi trop lourd ou interrompu. 10 Mo au plus par fichier.', 413)
  }
  const admin = createAdminClient()
  const espace = await espaceDeLEntreprise(admin, id, String(form.get('espace_id') ?? ''))
  if (!espace) return refus('Espace introuvable pour cette entreprise.', 404)

  const envoye = form.get('fichier')
  const fichier = envoye instanceof File && envoye.size > 0 ? envoye : null
  const saisi = form.get('titre')
  const titre = (typeof saisi === 'string' && saisi.trim()) || (fichier ? sansExtension(fichier.name) : '')

  const r = await enregistrerRessource(admin, espace.id, { groupe: form.get('groupe'), titre, texte: form.get('texte'), demandes: form.get('demandes') }, fichier)
  if (!r.ok) return refus(r.error, 400)
  revalidatePath(`/admin/entreprise/${id}`)
  return NextResponse.json({ ok: true })
}
