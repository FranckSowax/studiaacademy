'use server'

import { redirect } from 'next/navigation'
import { cleAgent } from '@/lib/prospection/regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifierSignaturePost } from './agent'
import { deciderPost } from './service'

/** Décision de Franck sur une publication, depuis le lien signé reçu sur WhatsApp. */
export async function deciderPublication(formData: FormData): Promise<void> {
  const id = String(formData.get('p') ?? '')
  const signature = String(formData.get('s') ?? '')
  const decision = formData.get('decision') === 'valide' ? 'valide' : 'refuse'
  const commentaire = String(formData.get('commentaire') ?? '') || null
  const secret = cleAgent()
  if (!secret || !verifierSignaturePost(secret, id, signature)) redirect('/valider-post?etat=invalide')
  const ok = await deciderPost(createAdminClient(), id, decision, commentaire)
  redirect(`/valider-post?etat=${ok ? decision : 'deja'}`)
}
