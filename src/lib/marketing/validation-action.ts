'use server'

import { randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { cleAgent } from '@/lib/prospection/regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { estIdVotant, verifierSignaturePost } from './agent'
import { voterPost } from './service'

export const COOKIE_VOTANT = 'mv_votant'

/**
 * Vote d'un membre du groupe marketing, d'un clic, depuis le lien signé reçu sur WhatsApp.
 * WHY: pas de saisie de numéro (demande de Franck) ; un cookie anonyme empêche seulement
 * un même navigateur de voter deux fois.
 */
export async function deciderPublication(formData: FormData): Promise<void> {
  const id = String(formData.get('p') ?? '')
  const signature = String(formData.get('s') ?? '')
  const vote = formData.get('decision') === 'valide' ? 'valide' : 'refuse'
  const commentaire = String(formData.get('commentaire') ?? '') || null
  const secret = cleAgent()
  if (!secret || !verifierSignaturePost(secret, id, signature)) redirect('/valider-post?etat=invalide')
  const jarre = await cookies()
  let votant = jarre.get(COOKIE_VOTANT)?.value
  if (!estIdVotant(votant)) {
    votant = randomUUID()
    jarre.set(COOKIE_VOTANT, votant, { httpOnly: true, secure: true, sameSite: 'lax', path: '/valider-post', maxAge: 60 * 60 * 24 * 365 })
  }
  const r = await voterPost(createAdminClient(), id, votant, vote, commentaire)
  redirect(`/valider-post?${new URLSearchParams({ p: id, s: signature, etat: r.etat })}`)
}
