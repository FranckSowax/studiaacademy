import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { estErreurComplet } from '@/lib/formations/places'

/**
 * Accès à la formation payée depuis une fiche concours.
 *
 * La demande retient la formation de la formule choisie (`formation_id`) et, si
 * le candidat était connecté, son compte (`user_id`). Une fois la demande payée :
 *  - compte connu : l'inscription à la formation est ouverte tout de suite ;
 *  - sinon : elle s'ouvre quand le candidat revient sur la fiche, connecté avec
 *    l'adresse e-mail (vérifiée) donnée dans sa demande.
 */

type Admin = SupabaseClient

export type ResultatAcces =
  | { etat: 'ouvert'; formationSlug: string }
  | { etat: 'deja'; formationSlug: string }
  | { etat: 'sans_compte' }
  | { etat: 'sans_formation' }
  | { etat: 'non_paye' }
  | { etat: 'complet' }
  | { etat: 'erreur' }

interface LigneDemande {
  id: string
  user_id: string | null
  formation_id: string | null
  enrollment_id: string | null
  paiement_statut: string
  besoin: string
  telephone: string | null
  payment_amount_fcfa: number | null
  payment_reference: string | null
}

const COLONNES =
  'id, user_id, formation_id, enrollment_id, paiement_statut, besoin, telephone, payment_amount_fcfa, payment_reference'

const AVEC_ACCES = ['active', 'completed']

async function slugDe(admin: Admin, formationId: string): Promise<string | null> {
  const { data } = await admin.from('formations').select('slug').eq('id', formationId).maybeSingle()
  return (data?.slug as string | undefined) ?? null
}

/** Ouvre l'accès d'une demande payée pour un compte donné. */
async function ouvrir(admin: Admin, d: LigneDemande, userId: string): Promise<ResultatAcces> {
  if (d.paiement_statut !== 'paye' || d.besoin === 'inscription') return { etat: 'non_paye' }
  if (!d.formation_id) return { etat: 'sans_formation' }
  const slug = await slugDe(admin, d.formation_id)
  if (!slug) return { etat: 'sans_formation' }

  const { data: existante } = await admin
    .from('formation_enrollments')
    .select('id, status')
    .eq('formation_id', d.formation_id)
    .eq('user_id', userId)
    .maybeSingle()

  let enrollmentId = (existante?.id as string | undefined) ?? null
  const dejaOuvert = AVEC_ACCES.includes(String(existante?.status ?? ''))
  if (!dejaOuvert) {
    const maintenant = new Date().toISOString()
    const { data: inscription, error } = await admin
      .from('formation_enrollments')
      .upsert(
        {
          formation_id: d.formation_id,
          user_id: userId,
          status: 'active',
          phone: d.telephone,
          payment_method: 'mobile_money',
          payment_amount_fcfa: d.payment_amount_fcfa,
          payment_reference: d.payment_reference,
          payment_proof_path: null,
          admin_note: 'Préparation payée depuis la fiche concours',
          granted_at: maintenant,
          granted_by: null,
          requested_at: maintenant,
        },
        { onConflict: 'formation_id,user_id' },
      )
      .select('id')
      .single()
    if (error || !inscription) {
      if (error && estErreurComplet(error.message)) return { etat: 'complet' }
      console.error(`[concours] accès non ouvert: ${error?.code ?? ''}`)
      return { etat: 'erreur' }
    }
    enrollmentId = inscription.id as string
  }

  const { error: erreurLiaison } = await admin
    .from('concours_inscriptions')
    .update({ user_id: userId, enrollment_id: enrollmentId, updated_at: new Date().toISOString() })
    .eq('id', d.id)
  if (erreurLiaison) console.error(`[concours] demande non liée: ${erreurLiaison.code ?? ''}`)

  revalidatePath('/admin/formations/inscriptions')
  revalidatePath('/admin/concours')
  return dejaOuvert ? { etat: 'deja', formationSlug: slug } : { etat: 'ouvert', formationSlug: slug }
}

/**
 * Après confirmation du paiement d'une demande : ouvre l'accès si le compte est connu.
 * Jamais d'exception : le paiement reste confirmé quoi qu'il arrive ici.
 */
export async function ouvrirAccesApresPaiement(admin: Admin, inscriptionId: string): Promise<ResultatAcces> {
  try {
    const { data, error } = await admin.from('concours_inscriptions').select(COLONNES).eq('id', inscriptionId).maybeSingle()
    if (error || !data) return { etat: 'erreur' }
    const d = data as unknown as LigneDemande
    if (d.paiement_statut !== 'paye' || d.besoin === 'inscription') return { etat: 'non_paye' }
    if (!d.formation_id) return { etat: 'sans_formation' }
    if (!d.user_id) return { etat: 'sans_compte' }
    return await ouvrir(admin, d, d.user_id)
  } catch {
    return { etat: 'erreur' }
  }
}

interface Utilisateur {
  id: string
  email?: string | null
  email_confirmed_at?: string | null
}

/**
 * Adresse utilisable pour retrouver une demande faite sans compte.
 * WHY: l'e-mail n'est retenu que vérifié, sinon n'importe qui pourrait
 * créer un compte à l'adresse d'un payeur et prendre son accès.
 */
function emailVerifie(user: Utilisateur): string | null {
  const brut = user.email && user.email_confirmed_at ? user.email.trim().toLowerCase() : null
  // Seules les adresses simples entrent dans le filtre PostgREST (ni virgule ni parenthèse).
  return brut && /^[a-z0-9._%+-]+@[a-z0-9.-]+$/.test(brut) ? brut : null
}

/**
 * Étapes d'inscription d'un concours, réservées à qui a payé sur sa fiche
 * (préparation ou aide à l'inscription) ou suit déjà sa préparation (`dejaInscrit`).
 * Liste vide sinon, et en cas de panne : le contenu vendu ne s'affiche jamais par défaut.
 */
export async function lireEtapesPayees(admin: Admin, concoursId: string, user: Utilisateur, dejaInscrit: boolean): Promise<string[]> {
  try {
    if (!dejaInscrit) {
      const email = emailVerifie(user)
      const requete = admin.from('concours_inscriptions').select('id').eq('concours_id', concoursId).eq('paiement_statut', 'paye')
      const { data } = await (
        email ? requete.or(`user_id.eq.${user.id},and(user_id.is.null,email.eq.${email})`) : requete.eq('user_id', user.id)
      ).limit(1)
      if (!data?.length) return []
    }
    const { data } = await admin.from('concours').select('etapes').eq('id', concoursId).maybeSingle()
    return (data?.etapes as string[] | undefined) ?? []
  } catch {
    return []
  }
}

/**
 * Élève connecté sur une fiche concours : ouvre les préparations qu'il a payées
 * sur cette fiche et dont l'accès n'est pas encore ouvert (demande faite sous
 * son compte, ou avec son adresse e-mail vérifiée). Renvoie le slug de la
 * dernière formation ouverte, ou null.
 */
export async function reclamerPrepasPayees(
  admin: Admin,
  concoursId: string,
  user: Utilisateur,
): Promise<string | null> {
  try {
    const email = emailVerifie(user)
    let requete = admin
      .from('concours_inscriptions')
      .select(COLONNES)
      .eq('concours_id', concoursId)
      .eq('paiement_statut', 'paye')
      .is('enrollment_id', null)
      .not('formation_id', 'is', null)
    requete = email ? requete.or(`user_id.eq.${user.id},and(user_id.is.null,email.eq.${email})`) : requete.eq('user_id', user.id)
    const { data, error } = await requete.limit(5)
    if (error || !data) return null
    let ouverte: string | null = null
    for (const d of data as unknown as LigneDemande[]) {
      const r = await ouvrir(admin, d, user.id)
      if (r.etat === 'ouvert' || r.etat === 'deja') ouverte = r.formationSlug
    }
    return ouverte
  } catch {
    return null
  }
}
