'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { controlerCatalogue, lireCatalogue } from './catalogue'
import { lireFicheProspect, type Fiche } from './fiche'
import { packGenerique } from './pack-generique'
import { SLUGS_SECTEURS_DIAGNOSTIC } from './secteurs'

type Resultat = { ok: true } | { ok: false; error: string }
export interface DepartementSaisi {
  label: string
  famille: string
  effectif: number | null
}
interface Ligne {
  id: string
  statut: string
  fiche: Fiche
  config: unknown
  origine_config: string | null
  updated_at: string
  company_profiles: { origine: string | null } | null
}

/**
 * Corrige les départements du diagnostic d'une entreprise prospectée. Avant publication, tout se
 * modifie, et le catalogue de secours suit les nouveaux départements. Après, seuls les effectifs
 * changent : les réponses déjà reçues sont rangées par département.
 */
export async function enregistrerDepartements(id: string, saisie: DepartementSaisi[]): Promise<Resultat> {
  await requireAdmin()
  if (!estUuid(id) || !Array.isArray(saisie)) return { ok: false, error: 'Demande invalide.' }
  const admin = createAdminClient()
  const { data } = await admin
    .from('company_diagnostics')
    .select('id, statut, fiche, config, origine_config, updated_at, company_profiles(origine)')
    .eq('id', id)
    .maybeSingle()
  const ligne = data as unknown as Ligne | null
  if (!ligne || ligne.company_profiles?.origine !== 'prospection') return { ok: false, error: 'Diagnostic de prospection introuvable.' }

  const lue = lireFicheProspect({ ...ligne.fiche, departements: saisie }, SLUGS_SECTEURS_DIAGNOSTIC)
  if (!lue.ok) return { ok: false, error: lue.error === 'Vérifiez les champs du formulaire.' ? 'Vérifiez les noms et les effectifs (1 à 5 000, ou vide).' : lue.error }
  const anciens = ligne.fiche.departements
  const memes = lue.fiche.departements.length === anciens.length && lue.fiche.departements.every((d, i) => d.label === anciens[i].label && d.famille === anciens[i].famille)
  const valeurs: Record<string, unknown> = {}
  if (memes) {
    valeurs.fiche = { ...ligne.fiche, departements: anciens.map((d, i) => ({ ...d, effectif: lue.fiche.departements[i].effectif })) }
  } else {
    if (!['demande', 'a_valider'].includes(ligne.statut)) return { ok: false, error: 'Le questionnaire est publié : seuls les effectifs peuvent encore changer.' }
    // Un catalogue écrit par le modèle est gardé ; ses défauts disent ce qui ne correspond plus.
    const garde = ligne.origine_config === 'modele' ? lireCatalogue(ligne.config) : null
    const catalogue = garde ?? packGenerique(lue.fiche.departements)
    valeurs.fiche = { ...ligne.fiche, departements: lue.fiche.departements }
    valeurs.config = catalogue
    valeurs.defauts = controlerCatalogue(catalogue, lue.fiche.departements)
    valeurs.statut = 'a_valider'
    if (!garde) valeurs.origine_config = 'pack'
  }
  const { data: maj, error } = await admin.from('company_diagnostics').update(valeurs).eq('id', id).eq('statut', ligne.statut).eq('updated_at', ligne.updated_at).select('id')
  if (error || !maj?.length) return { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }
  revalidatePath('/admin/entreprise/diagnostics')
  revalidatePath(`/admin/entreprise/diagnostics/${id}`)
  return { ok: true }
}
