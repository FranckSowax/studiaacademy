import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireCatalogue } from '@/lib/diagnostic-ia/catalogue'
import { exporterCsv, exporterJson, nomFichier } from '@/lib/diagnostic-ia/export'
import { ficheLisible } from '@/lib/diagnostic-ia/fiche'
import { lireDiagnostic } from '@/lib/diagnostic-ia/lecture'
import { lireReponses } from '@/lib/diagnostic-ia/reponses-lecture'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const TYPES = { csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8' } as const
type Format = keyof typeof TYPES
const estFormat = (v: string): v is Format => v === 'csv' || v === 'json'

const erreur = (message: string, status: number) => NextResponse.json({ error: message }, { status })

/**
 * « Exporter en CSV » et « Exporter en JSON » : les réponses brutes d'un diagnostic, fonctions
 * et textes libres compris. Réservé aux admins ; jamais mis en cache.
 * WHY: une lecture en échec ou tronquée (plus de 5 000 réponses) donne une erreur et non un
 * fichier — un export partiel passerait pour complet.
 *
 * @example
 * GET /api/admin/diagnostics/3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071/export?format=json
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!estUuid(id)) return erreur('Demande introuvable', 404)
  const format = new URL(request.url).searchParams.get('format') ?? 'csv'
  if (!estFormat(format)) return erreur('Format inconnu : csv ou json.', 400)

  const admin = createAdminClient()
  const diagnostic = await lireDiagnostic(admin, id)
  if (!diagnostic) return erreur('Demande introuvable', 404)
  const catalogue = lireCatalogue(diagnostic.config)
  if (!catalogue || !ficheLisible(diagnostic.fiche)) return erreur('Le catalogue de cette demande est illisible.', 409)

  const { reponses, erreur: illisible, tronque } = await lireReponses(admin, id)
  if (illisible) return erreur('Les réponses sont illisibles pour le moment. Réessayez.', 503)
  if (tronque) return erreur('Trop de réponses pour un export complet.', 409)
  if (reponses.length === 0) return erreur('Aucune réponse à exporter pour le moment.', 409)

  const corps = format === 'json' ? exporterJson(reponses) : exporterCsv(reponses, diagnostic.fiche, catalogue)
  return new Response(corps, {
    headers: {
      'Content-Type': TYPES[format],
      'Content-Disposition': `attachment; filename="${nomFichier(diagnostic.fiche.nom, format)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
