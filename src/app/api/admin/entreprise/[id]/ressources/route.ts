import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { espaceDeLEntreprise } from '@/lib/entreprise/ressources-acces'
import { enregistrerRessource } from '@/lib/entreprise/ressources-enregistrement'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const FICHIERS_MAX = 12
const sansExtension = (nom: string) => nom.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()

/**
 * POST /api/admin/entreprise/[id]/ressources — ajoute une ou plusieurs
 * ressources à un espace (formulaire multipart). Admin uniquement.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  // Un formulaire d'un autre site ne doit pas pouvoir écrire ici.
  const origine = request.headers.get('origin')
  if (origine && new URL(origine).host !== request.headers.get('host')) {
    return NextResponse.json({ ok: false, error: 'Origine refusée.' }, { status: 403 })
  }

  const form = await request.formData()
  const admin = createAdminClient()
  const espace = await espaceDeLEntreprise(admin, id, String(form.get('espace_id') ?? ''))
  if (!espace) return NextResponse.json({ ok: false, error: 'Espace introuvable pour cette entreprise.' }, { status: 404 })

  const fichiers = form.getAll('fichiers').filter((f): f is File => f instanceof File && f.size > 0)
  if (fichiers.length > FICHIERS_MAX) {
    return NextResponse.json({ ok: false, error: `Envoyez ${FICHIERS_MAX} fichiers au plus à la fois.` }, { status: 400 })
  }
  const saisie = { groupe: form.get('groupe'), titre: form.get('titre'), texte: form.get('texte'), demandes: form.get('demandes') }

  let ajoutees = 0
  const erreurs: string[] = []
  if (fichiers.length <= 1) {
    const r = await enregistrerRessource(admin, espace.id, saisie, fichiers[0] ?? null)
    if (r.ok) ajoutees = 1
    else erreurs.push(r.error)
  } else {
    for (const fichier of fichiers) {
      const r = await enregistrerRessource(admin, espace.id, { groupe: saisie.groupe, titre: sansExtension(fichier.name) }, fichier)
      if (r.ok) ajoutees++
      else erreurs.push(`${fichier.name} : ${r.error}`)
    }
  }
  if (ajoutees > 0) revalidatePath(`/admin/entreprise/${id}`)
  return NextResponse.json({ ok: erreurs.length === 0, ajoutees, error: erreurs.join(' ') || undefined }, { status: ajoutees > 0 ? 200 : 400 })
}
