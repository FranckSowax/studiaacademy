import { NextResponse } from 'next/server'
import { lireCatalogue } from '@/lib/diagnostic-ia/catalogue'
import { estCode } from '@/lib/diagnostic-ia/code'
import { enregistrerReponse } from '@/lib/diagnostic-ia/collecte'
import { lireCorpsBorne } from '@/lib/diagnostic-ia/corps'
import { ficheLisible } from '@/lib/diagnostic-ia/fiche'
import { lireReponse } from '@/lib/diagnostic-ia/reponse'
import { clientIpFrom, consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

const TAILLE_MAX_OCTETS = 30_000
const TROP_D_ENVOIS = 'Trop d’envois. Réessayez dans quelques minutes.'
const FERME = 'Ce questionnaire est fermé.'
const refus = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status })

/**
 * Réception d'une réponse au diagnostic IA. Aucun compte : le code du questionnaire suffit.
 * Le serveur valide, recalcule heures et potentiel, puis enregistre.
 * Ordre des gardes : quota par adresse, taille du corps, questionnaire ouvert, réponse valide,
 * quota du questionnaire, enregistrement.
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!estCode(code)) return refus(404, 'Questionnaire introuvable.')

  const ip = clientIpFrom(request.headers)
  if (!(await consumeRateLimit(`diag-reponse:ip:${ip}`, RATE_LIMITS.diagnosticReponsePerIp))) return refus(429, TROP_D_ENVOIS)

  const lecture = await lireCorpsBorne(request, TAILLE_MAX_OCTETS)
  if (!lecture.ok) return refus(413, 'Réponse trop volumineuse.')
  let corps: unknown
  try {
    corps = JSON.parse(lecture.texte)
  } catch {
    return refus(400, 'Réponse illisible.')
  }

  const admin = createAdminClient()
  const { data } = await admin.from('company_diagnostics').select('id, statut, fiche, config').eq('code', code).maybeSingle()
  const diagnostic = data as { id: string; statut: string; fiche: unknown; config: unknown } | null
  if (!diagnostic) return refus(404, 'Questionnaire introuvable.')
  if (diagnostic.statut !== 'publie') return refus(409, FERME)
  const catalogue = lireCatalogue(diagnostic.config)
  // Une fiche abîmée en base vaut un questionnaire fermé : jamais une exception.
  if (!catalogue || !ficheLisible(diagnostic.fiche)) return refus(409, FERME)

  const lu = lireReponse(corps, catalogue, diagnostic.fiche.departements)
  if (!lu.ok) return refus(400, lu.error)
  // WHY: le quota du questionnaire n'est consommé que par une réponse valide pour un questionnaire
  // ouvert — un code inventé ou un corps invalide ne peut pas l'épuiser à la place des employés.
  if (!(await consumeRateLimit(`diag-reponse:code:${code}`, RATE_LIMITS.diagnosticReponsePerCode))) return refus(429, TROP_D_ENVOIS)
  if (!(await enregistrerReponse(admin, diagnostic.id, lu.reponse))) return refus(503, 'Enregistrement impossible pour le moment.')
  return NextResponse.json({ ok: true })
}
