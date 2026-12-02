import { NextRequest, NextResponse } from 'next/server'
import { parseDripSlot, type DripFlux } from '@/lib/diffusion/rules'
import { diffusionInstalled, runFlux } from '@/lib/diffusion/runner'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { createAdminClient } from '@/lib/supabase/admin'

// « Publier maintenant » ou « Aperçu » depuis l'onglet Diffusion : même moteur que la tâche
// planifiée, forcé (ni créneau ni verrou horaire). Corps : { slot, flux?, dry?, advance? }.

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request: NextRequest) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  const admin = createAdminClient()
  if (!(await diffusionInstalled(admin))) {
    return NextResponse.json({ error: 'Journal de la diffusion absent : appliquez la migration dans Supabase.' }, { status: 409 })
  }

  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const slot = parseDripSlot(body.slot)
  const fluxes: DripFlux[] = body.flux === 'products' ? ['products'] : body.flux === 'announcements' ? ['announcements'] : ['products', 'announcements']
  const results = []
  for (const flux of fluxes) {
    results.push({
      flux,
      result: await runFlux(admin, { actor: me.name, slot, flux, force: true, dry: body.dry === true, advance: body.advance !== false }),
    })
  }
  return NextResponse.json({ slot, results })
}
