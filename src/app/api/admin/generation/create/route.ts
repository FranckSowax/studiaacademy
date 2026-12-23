import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { creerGeneration, type DemandeGeneration } from '@/lib/formations/generation-creation'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin' && profile?.role !== 'super_admin') {
    return NextResponse.json({ error: 'Accès admin requis' }, { status: 403 })
  }

  const demande = (await request.json()) as DemandeGeneration
  const { id, error } = await creerGeneration(supabase, user.id, demande)
  if (!id) return NextResponse.json({ error }, { status: 500 })
  return NextResponse.json(error ? { error, generation_id: id } : { generation_id: id })
}
