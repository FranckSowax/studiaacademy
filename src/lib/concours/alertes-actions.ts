'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { attendDate } from './alertes-regles'
import { aujourdhuiLibreville, type Concours } from './regles'

/** Alerte WhatsApp « date publiée » : gestes du visiteur connecté, et relance par l'équipe. */

type Resultat = { ok: true } | { ok: false; error: string }
const IMPOSSIBLE: Resultat = { ok: false, error: 'Enregistrement impossible. Réessayez dans un instant.' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Compte connecté, dans la limite des gestes par heure. */
async function visiteur(): Promise<{ id: string } | { ok: false; error: string }> {
  const { data } = await (await createClient()).auth.getUser()
  if (!data.user) return { ok: false, error: 'Connectez-vous pour être prévenu.' }
  if (!(await consumeRateLimit(`alerte-concours:${data.user.id}`, RATE_LIMITS.alerteConcoursPerUser))) {
    return { ok: false, error: 'Trop de demandes. Réessayez plus tard.' }
  }
  return { id: data.user.id }
}

/** Inscrit la personne connectée à l'alerte, ou change son numéro. */
export async function activerAlerte(concoursId: string, telephone: string): Promise<Resultat> {
  if (!UUID.test(concoursId) || typeof telephone !== 'string') return IMPOSSIBLE
  const numero = normalizePhone(telephone.slice(0, 40))
  if (!isValidPhone(numero)) return { ok: false, error: 'Numéro WhatsApp invalide. Exemple : +241 077 12 34 56.' }
  const u = await visiteur()
  if ('ok' in u) return u
  const db = createAdminClient()
  const { data } = await db
    .from('concours')
    .select('slug, statut, date_ouverture, date_limite, date_epreuve')
    .eq('id', concoursId)
    .eq('publie', true)
    .maybeSingle()
  if (!data) return { ok: false, error: 'Concours introuvable.' }
  const c = data as Pick<Concours, 'slug' | 'statut' | 'date_ouverture' | 'date_limite' | 'date_epreuve'>
  if (!attendDate(c, aujourdhuiLibreville())) return { ok: false, error: 'La date vient d’être publiée : rechargez la page.' }

  const { error } = await db
    .from('concours_alertes')
    .upsert(
      { concours_id: concoursId, user_id: u.id, telephone: numero, statut: 'en_attente', envoyee_le: null, updated_at: new Date().toISOString() },
      { onConflict: 'concours_id,user_id' },
    )
  if (error) return IMPOSSIBLE
  // Numéro gardé sur le compte s'il n'en avait pas : il sera proposé sur les autres concours.
  await db.from('profiles').update({ phone: `+${numero}` }).eq('id', u.id).is('phone', null)
  revalidatePath(`/concours/${c.slug}`)
  return { ok: true }
}

/** Retire l'alerte de la personne connectée. */
export async function retirerAlerte(concoursId: string): Promise<Resultat> {
  if (!UUID.test(concoursId)) return IMPOSSIBLE
  const u = await visiteur()
  if ('ok' in u) return u
  const { error } = await createAdminClient().from('concours_alertes').delete().eq('concours_id', concoursId).eq('user_id', u.id)
  return error ? IMPOSSIBLE : { ok: true }
}

/** Équipe : remet en file les alertes en échec d'une fiche. */
export async function relancerAlertes(concoursId: string): Promise<Resultat> {
  await requireAdmin()
  if (!UUID.test(concoursId)) return IMPOSSIBLE
  const { error } = await createAdminClient()
    .from('concours_alertes')
    .update({ statut: 'en_attente', updated_at: new Date().toISOString() })
    .eq('concours_id', concoursId)
    .eq('statut', 'echec')
  if (error) return IMPOSSIBLE
  revalidatePath('/admin/concours')
  return { ok: true }
}
