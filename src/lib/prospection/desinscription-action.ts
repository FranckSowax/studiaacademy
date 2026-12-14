'use server'

import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { cleAgent, verifierDesinscription } from './regles'
import { desinscrire } from './service'

/**
 * Désinscription confirmée par le destinataire d'un message de prospection.
 * Le lien est signé (HMAC) : seul le destinataire du message peut désinscrire ce contact.
 */
export async function confirmerDesinscription(formData: FormData): Promise<void> {
  const contact = String(formData.get('c') ?? '')
  const signature = String(formData.get('s') ?? '')
  const secret = cleAgent()
  if (!secret || !verifierDesinscription(secret, contact, signature)) redirect('/desinscription?etat=invalide')
  const ok = await desinscrire(createAdminClient(), contact)
  redirect(`/desinscription?etat=${ok ? 'fait' : 'erreur'}`)
}
