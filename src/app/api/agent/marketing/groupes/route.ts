import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { getConfig, resolveLidToPhone } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Brut = Record<string, unknown>

const idDe = (g: Brut): string => {
  const id = g.id as unknown
  if (typeof id === 'string') return id
  if (id && typeof id === 'object' && typeof (id as Brut)._serialized === 'string') return String((id as Brut)._serialized)
  return String(g.JID ?? g.jid ?? '')
}
const nomDe = (g: Brut): string => String(g.subject ?? g.name ?? (g.groupMetadata as Brut | undefined)?.subject ?? '')

/**
 * GET /api/agent/marketing/groupes?nom=Marketing — groupes WhatsApp de la session WAHA dont le nom
 * contient « nom », avec leurs membres (numéros). Sert à régler MARKETING_VALIDATION_WHATSAPP et MARKETING_VOTANTS.
 */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const config = getConfig()
  if (!config) return json({ error: 'WhatsApp non configuré.' }, 500)
  const nom = (new URL(request.url).searchParams.get('nom') ?? '').toLowerCase()
  const entetes = { Accept: 'application/json', 'X-Api-Key': config.apiKey }
  const base = `${config.baseUrl}/api/${encodeURIComponent(config.session)}/groups`
  const res = await fetch(base, { headers: entetes, signal: AbortSignal.timeout(20_000) }).catch(() => null)
  if (!res?.ok) return json({ error: `Liste des groupes indisponible (${res?.status ?? 'réseau'}).` }, 502)
  const brut = (await res.json().catch(() => [])) as Brut[] | Record<string, Brut>
  const groupes = (Array.isArray(brut) ? brut : Object.values(brut)).filter((g) => nomDe(g).toLowerCase().includes(nom)).slice(0, 10)
  const out = []
  for (const g of groupes) {
    const id = idDe(g)
    const r = await fetch(`${base}/${encodeURIComponent(id)}/participants`, { headers: entetes, signal: AbortSignal.timeout(20_000) }).catch(() => null)
    const parts = r?.ok ? ((await r.json().catch(() => [])) as Brut[]) : []
    const membres = []
    for (const m of parts) {
      const mid = idDe(m)
      const tel = mid.endsWith('@lid') ? await resolveLidToPhone(mid) : mid.split('@')[0]
      membres.push({ id: mid, telephone: tel, admin: Boolean(m.admin || m.isAdmin || m.role === 'admin' || m.role === 'superadmin') })
    }
    out.push({ id, nom: nomDe(g), membres })
  }
  return json({ groupes: out })
}
