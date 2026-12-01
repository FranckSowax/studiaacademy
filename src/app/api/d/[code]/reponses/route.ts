import { NextResponse } from 'next/server'
import { lireCatalogue } from '@/lib/diagnostic-ia/catalogue'
import { estCode } from '@/lib/diagnostic-ia/code'
import { enregistrerReponse } from '@/lib/diagnostic-ia/collecte'
import type { Fiche } from '@/lib/diagnostic-ia/fiche'
import { lireReponse } from '@/lib/diagnostic-ia/reponse'
import { clientIpFrom, consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

const TAILLE_MAX = 30_000
const refus = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status })

/**
 * Réception d'une réponse au diagnostic IA. Aucun compte : le code du questionnaire suffit.
 * Le serveur valide, recalcule heures et potentiel, puis enregistre.
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!estCode(code)) return refus(404, 'Questionnaire introuvable.')

  const ip = clientIpFrom(request.headers)
  if (
    !(await consumeRateLimit(`diag-reponse:ip:${ip}`, RATE_LIMITS.diagnosticReponsePerIp)) ||
    !(await consumeRateLimit(`diag-reponse:code:${code}`, RATE_LIMITS.diagnosticReponsePerCode))
  ) {
    return refus(429, 'Trop d’envois. Réessayez dans quelques minutes.')
  }

  const texte = await request.text()
  if (texte.length > TAILLE_MAX) return refus(413, 'Réponse trop volumineuse.')
  let corps: unknown
  try {
    corps = JSON.parse(texte)
  } catch {
    return refus(400, 'Réponse illisible.')
  }

  const admin = createAdminClient()
  const { data } = await admin.from('company_diagnostics').select('id, statut, fiche, config').eq('code', code).maybeSingle()
  const diagnostic = data as { id: string; statut: string; fiche: Fiche; config: unknown } | null
  if (!diagnostic) return refus(404, 'Questionnaire introuvable.')
  if (diagnostic.statut !== 'publie') return refus(409, 'Ce questionnaire est fermé.')
  const catalogue = lireCatalogue(diagnostic.config)
  if (!catalogue) return refus(409, 'Ce questionnaire est fermé.')

  const lu = lireReponse(corps, catalogue, diagnostic.fiche.departements)
  if (!lu.ok) return refus(400, lu.error)
  if (!(await enregistrerReponse(admin, diagnostic.id, lu.reponse))) return refus(503, 'Enregistrement impossible pour le moment.')
  return NextResponse.json({ ok: true })
}
