'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireFiche } from './fiche'
import { REFERENTIELS_VERSION } from './referentiels'
import { libelleSecteur, SLUGS_SECTEURS_DIAGNOSTIC } from './secteurs'

type Resultat = { ok: true; id: string } | { ok: false; error: string }
const ECHEC = { ok: false, error: 'Enregistrement impossible pour le moment. Réessayez.' } as const

/**
 * Diagnostic de prospection : l'équipe crée l'entreprise et sa demande de diagnostic
 * à partir de la recherche commerciale, sans compte client.
 * WHY: `demandeur_id` reste vide. C'est ce qui empêche la publication d'écrire au prospect :
 * l'invitation est relue puis envoyée par l'équipe (voir publierDiagnostic).
 *
 * @example
 * const r = await creerDiagnosticProspection(saisie)
 * if (r.ok) router.push(`/admin/entreprise/diagnostics/${r.id}`)
 */
export async function creerDiagnosticProspection(saisie: unknown): Promise<Resultat> {
  const { userId } = await requireAdmin()
  const lu = lireFiche(saisie, SLUGS_SECTEURS_DIAGNOSTIC)
  if (!lu.ok) return lu
  const fiche = lu.fiche

  const admin = createAdminClient()
  const secteur = fiche.secteur === 'autre' ? fiche.activite.slice(0, 80) : libelleSecteur(fiche.secteur)
  const { data: entreprise, error: erreurEntreprise } = await admin
    .from('company_profiles')
    .insert({
      nom_entreprise: fiche.nom,
      secteur,
      ville: fiche.ville || null,
      contact_nom: fiche.contact.nom,
      contact_email: fiche.contact.email,
      contact_phone: fiche.contact.telephone,
      direction_nom: fiche.contact.nom,
      direction_email: fiche.contact.email,
      notes: 'Créée depuis la prospection (diagnostic IA).',
      cree_par_admin: userId,
    })
    .select('id')
    .single()
  if (erreurEntreprise || !entreprise) {
    console.error(`[diagnostic-ia] création de l'entreprise prospect impossible (${erreurEntreprise?.code})`)
    return ECHEC
  }

  const { data: diagnostic, error } = await admin
    .from('company_diagnostics')
    .insert({
      company_id: (entreprise as { id: string }).id,
      demandeur_id: null,
      statut: 'demande',
      fiche,
      referentiels_version: REFERENTIELS_VERSION,
    })
    .select('id')
    .single()
  if (error || !diagnostic) {
    console.error(`[diagnostic-ia] demande de prospection impossible (${error?.code})`)
    return ECHEC
  }

  revalidatePath('/admin/entreprise')
  revalidatePath('/admin/entreprise/diagnostics')
  return { ok: true, id: (diagnostic as { id: string }).id }
}
