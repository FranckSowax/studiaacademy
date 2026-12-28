import { sendEmail } from '@/lib/email/send'
import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

/**
 * Prévient le responsable du dossier qu'un participant est bloqué. Un message
 * non parti ne bloque jamais l'appelant : la réponse est déjà enregistrée.
 */
export async function prevenirResponsable(
  admin: Admin,
  espaceId: string,
  { prenom, tache, blocage }: { prenom: string | null; tache: string; blocage: string },
): Promise<void> {
  try {
    const espace = await admin.from('formation_espaces').select('titre, company_session_id').eq('id', espaceId).maybeSingle()
    const e = espace.data as { titre: string; company_session_id: string } | null
    if (!e) return
    const lien = await admin.from('company_sessions').select('company_id').eq('id', e.company_session_id).maybeSingle()
    const companyId = (lien.data as { company_id: string } | null)?.company_id
    if (!companyId) return
    const entreprise = await admin.from('company_profiles').select('nom_entreprise, responsable_id').eq('id', companyId).maybeSingle()
    const c = entreprise.data as { nom_entreprise: string; responsable_id: string | null } | null
    if (!c) return
    const profil = c.responsable_id ? await admin.from('profiles').select('email').eq('id', c.responsable_id).maybeSingle() : { data: null }
    const adresse = (profil.data as { email: string | null } | null)?.email
    if (!adresse) {
      console.error('[suivi] demande d’aide sans responsable de dossier')
      return
    }
    await sendEmail({
      to: adresse,
      subject: `Demande d’aide après formation — ${c.nom_entreprise}`,
      text: [
        `${prenom ?? 'Un participant'} signale un blocage après « ${e.titre} » (${c.nom_entreprise}).`,
        '',
        `Tâche : ${tache}`,
        `Blocage ou question : ${blocage}`,
        '',
        'Les réponses sont dans le dossier de l’entreprise, section « Ressources et suivi ».',
      ].join('\n'),
    })
  } catch {
    console.error('[suivi] alerte au responsable non envoyée')
  }
}
