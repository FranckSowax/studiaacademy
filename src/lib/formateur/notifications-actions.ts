'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Marque une notification du compte connecté comme lue.
 * WHY: client du compte, pas service_role — la règle d'accès de la table
 * garantit qu'on ne touche que les siennes ; le filtre user_id le redit.
 */
export async function marquerNotificationLue(id: string): Promise<void> {
  if (!UUID.test(id)) return
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return
  await supabase.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', user.id)
  revalidatePath('/professeur', 'layout')
}

/** Marque toutes les notifications du compte connecté comme lues. */
export async function marquerToutesLues(): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return
  await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false)
  revalidatePath('/professeur', 'layout')
}
