import { NextRequest, NextResponse } from 'next/server'
import { getInboxIdentity } from '@/lib/inbox/identity'
import { DossierError, searchCompanies } from '@/lib/copilot/dossier'

export const dynamic = 'force-dynamic'

/** Dossiers entreprise à relier à une conversation (nom seulement, 20 au plus). */
export async function GET(request: NextRequest) {
  const me = await getInboxIdentity()
  if (!me) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  try {
    return NextResponse.json({ items: await searchCompanies(request.nextUrl.searchParams.get('q') ?? '') })
  } catch (error) {
    if (error instanceof DossierError) return NextResponse.json({ error: error.message }, { status: error.status })
    return NextResponse.json({ error: 'Dossiers entreprise indisponibles' }, { status: 500 })
  }
}
