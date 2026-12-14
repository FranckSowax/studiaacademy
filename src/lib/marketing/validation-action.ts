'use server'

import { redirect } from 'next/navigation'
import { cleAgent } from '@/lib/prospection/regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizePhone } from '@/lib/whatsapp'
import { verifierSignaturePost } from './agent'
import { voterPost } from './service'

/** Vote d'un membre du groupe marketing sur une publication, depuis le lien signé reçu sur WhatsApp. */
export async function deciderPublication(formData: FormData): Promise<void> {
  const id = String(formData.get('p') ?? '')
  const signature = String(formData.get('s') ?? '')
  const vote = formData.get('decision') === 'valide' ? 'valide' : 'refuse'
  const commentaire = String(formData.get('commentaire') ?? '') || null
  const telephone = normalizePhone(String(formData.get('telephone') ?? ''))
  const secret = cleAgent()
  if (!secret || !verifierSignaturePost(secret, id, signature)) redirect('/valider-post?etat=invalide')
  const r = await voterPost(createAdminClient(), id, telephone, vote, commentaire)
  const retour = new URLSearchParams({ p: id, s: signature, etat: r.etat, oui: String(r.oui), non: String(r.non) })
  redirect(`/valider-post?${retour}`)
}
