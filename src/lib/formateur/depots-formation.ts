// ============================================
// Dépôt de formations — lien avec la fiche de vente (table formations)
// ============================================

import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { Depot } from './depots'
import { INDISPONIBLE } from './remuneration'

type Admin = ReturnType<typeof createAdminClient>
type DepotVendu = Pick<Depot, 'id' | 'nom' | 'presentation' | 'prix_vente_fcfa' | 'duree'>

/**
 * Dépôt dont vient une génération, ou null.
 * WHY: une panne renvoie une erreur, pas null ; sinon la formation du
 * formateur serait publiée tout de suite, et gratuite.
 */
export async function depotDeLaGeneration(admin: Admin, generationId: string): Promise<{ depot: DepotVendu | null; erreur: string | null }> {
  const { data, error } = await admin
    .from('formateur_depots')
    .select('id, nom, presentation, prix_vente_fcfa, duree')
    .eq('generation_id', generationId)
    .maybeSingle()
  if (error) return { depot: null, erreur: TABLE_ABSENTE.has(error.code) ? null : INDISPONIBLE }
  return { depot: data as DepotVendu | null, erreur: null }
}

/** Champs de la fiche repris du dossier : brouillon, au prix de l'accord. */
export function champsFormationDuDepot(depot: DepotVendu) {
  return {
    is_published: false,
    type_formation: 'formation_partenaire' as const,
    prix_fcfa: depot.prix_vente_fcfa ?? 0,
    duree_estimee: depot.duree,
    formateur_nom: depot.nom,
    formateur_bio: depot.presentation,
  }
}

export async function rattacherFormation(admin: Admin, depotId: string, formationId: string): Promise<boolean> {
  const { error } = await admin.from('formateur_depots').update({ formation_id: formationId }).eq('id', depotId)
  if (error) console.error(`[depots] fiche non rattachée: ${error.code ?? ''}`)
  return !error
}

/** Adresse unique d'une fiche, comme pour les autres formations du catalogue. */
export function slugFormation(titre: string, suffixe: string): string {
  const base = titre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 50)
  return `${base || 'formation'}-${suffixe}`
}

export interface EtatFormation {
  titre: string
  slug: string
  publiee: boolean
  liveCode: string | null
  lecons: number
  datesPubliees: number
  dates: { id: string; date_debut: string; is_published: boolean; places_total: number; places_reservees: number }[]
}

/** Contenu et dates d'une fiche, pour savoir si elle peut être vendue. */
export async function lireEtatFormation(admin: Admin, formationId: string): Promise<{ etat: EtatFormation | null; erreur: string | null }> {
  const [formation, lecons, dates] = await Promise.all([
    admin.from('formations').select('titre, slug, is_published, live_code').eq('id', formationId).maybeSingle(),
    admin.from('formation_lessons').select('id', { count: 'exact', head: true }).eq('formation_id', formationId),
    admin
      .from('presentiel_sessions')
      .select('id, date_debut, is_published, places_total, places_reservees')
      .eq('formation_id', formationId)
      .order('date_debut', { ascending: false }),
  ])
  if (formation.error || lecons.error || dates.error) return { etat: null, erreur: INDISPONIBLE }
  if (!formation.data) return { etat: null, erreur: null }
  const lignes = (dates.data ?? []) as EtatFormation['dates']
  return {
    etat: {
      titre: formation.data.titre as string,
      slug: formation.data.slug as string,
      publiee: formation.data.is_published === true,
      liveCode: (formation.data.live_code as string | null) ?? null,
      lecons: lecons.count ?? 0,
      dates: lignes,
      datesPubliees: lignes.filter((d) => d.is_published).length,
    },
    erreur: null,
  }
}
