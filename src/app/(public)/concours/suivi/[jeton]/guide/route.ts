import { getAppConfig } from '@/lib/config/app-config'
import { lireDossier } from '@/lib/concours/suivi'
import { guideHtml } from '@/lib/concours/suivi-guide'
import { estJetonDossier } from '@/lib/concours/suivi-regles'
import { clientIpFrom, consumeRateLimit } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

/** GET — guide d'inscription du candidat, document HTML autonome. `?telecharger=1` l'enregistre. */
export async function GET(request: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const refus = (texte: string, status: number) => new Response(texte, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  if (!estJetonDossier(jeton)) return refus('Guide introuvable.', 404)
  if (!(await consumeRateLimit(`dossier-concours:ip:${clientIpFrom(request.headers)}`, { limit: 300, windowSeconds: 3600 }))) return refus('Trop de demandes.', 429)
  const { dossier, erreur } = await lireDossier(createAdminClient(), { jeton })
  if (erreur) return refus('Guide momentanément indisponible.', 503)
  if (!dossier || dossier.arrete) return refus('Guide introuvable.', 404)
  const html = guideHtml(dossier, `${getAppConfig().brand.siteUrl}/concours/suivi/${jeton}`)
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      ...(new URL(request.url).searchParams.get('telecharger') ? { 'Content-Disposition': `attachment; filename="guide-${dossier.concours.slug}.html"` } : {}),
    },
  })
}
