'use server'

import { revalidatePath } from 'next/cache'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { sendWhatsApp } from '@/lib/whatsapp'
import { lireFiche } from './fiche'
import { STATUTS_EN_COURS } from './lecture'
import { REFERENTIELS_VERSION } from './referentiels'
import { libelleSecteur, SLUGS_SECTEURS_DIAGNOSTIC } from './secteurs'

type Resultat = { ok: true } | { ok: false; error: string }
const ECHEC: Resultat = { ok: false, error: 'Enregistrement impossible pour le moment. Réessayez.' }
const DEJA_EN_COURS: Resultat = { ok: false, error: 'Vous avez déjà une demande en cours.' }
/** Code Postgres d'une violation de contrainte d'unicité. */
const UNICITE_VIOLEE = '23505'

/**
 * Demande de diagnostic IA par un gérant connecté.
 * WHY: aucune génération ici — seul un admin déclenche le modèle, ce qui évite les abus.
 *
 * @example
 * const r = await demanderDiagnostic(saisie)
 * if (!r.ok) afficher(r.error)
 */
export async function demanderDiagnostic(saisie: unknown): Promise<Resultat> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Connectez-vous pour demander un diagnostic.' }

  const lu = lireFiche(saisie, SLUGS_SECTEURS_DIAGNOSTIC)
  if (!lu.ok) return lu
  const fiche = lu.fiche

  if (!(await consumeRateLimit(`diag-demande:${user.id}`, RATE_LIMITS.diagnosticDemandePerUser))) {
    return { ok: false, error: 'Trop de demandes aujourd’hui. Réessayez demain.' }
  }

  const admin = createAdminClient()
  const { data: enCours, error: erreurEnCours } = await admin
    .from('company_diagnostics')
    .select('id')
    .eq('demandeur_id', user.id)
    .in('statut', STATUTS_EN_COURS)
    .limit(1)
  // Une lecture en échec ne vaut pas « aucune demande » : on n'enregistre rien.
  if (erreurEnCours) {
    console.error(`[diagnostic-ia] recherche d'une demande en cours impossible (${erreurEnCours.code})`)
    return ECHEC
  }
  if ((enCours ?? []).length > 0) return DEJA_EN_COURS

  const { data: existante } = await admin.from('company_profiles').select('id').eq('user_id', user.id).maybeSingle()
  let companyId = (existante as { id: string } | null)?.id ?? null
  if (!companyId) {
    // « Autre secteur » ne dit rien : l'activité précise le remplace dans la fiche de l'entreprise.
    const secteur = fiche.secteur === 'autre' ? fiche.activite.slice(0, 80) : libelleSecteur(fiche.secteur)
    const { data: creee, error } = await admin
      .from('company_profiles')
      .insert({
        user_id: user.id,
        nom_entreprise: fiche.nom,
        secteur,
        ville: fiche.ville || null,
        contact_nom: fiche.contact.nom,
        contact_email: fiche.contact.email,
        contact_phone: fiche.contact.telephone,
      })
      .select('id')
      .single()
    if (error || !creee) {
      console.error(`[diagnostic-ia] création de l'entreprise impossible (${error?.code})`)
      return ECHEC
    }
    companyId = (creee as { id: string }).id
  }

  const { error } = await admin
    .from('company_diagnostics')
    .insert({ company_id: companyId, demandeur_id: user.id, statut: 'demande', fiche, referentiels_version: REFERENTIELS_VERSION })
    .select('id')
    .single()
  if (error) {
    // WHY: deux envois simultanés passent tous deux la lecture ci-dessus ; l'index unique partiel
    // company_diagnostics_une_en_cours_idx refuse le second (violation d'unicité).
    if (error.code === UNICITE_VIOLEE) return DEJA_EN_COURS
    console.error(`[diagnostic-ia] demande impossible (${error.code})`)
    return ECHEC
  }

  const telephone = process.env.STUDIA_TEAM_PHONE
  if (telephone) {
    // Le message à l'équipe ne doit jamais faire échouer la demande.
    await sendWhatsApp(telephone, `Nouvelle demande de diagnostic IA : ${fiche.nom} (${fiche.departements.length} département(s)). À traiter dans /admin/entreprise/diagnostics`).catch(() => false)
  }
  revalidatePath('/entreprise/diagnostic')
  revalidatePath('/admin/entreprise/diagnostics')
  return { ok: true }
}
