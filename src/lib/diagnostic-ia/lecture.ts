import type { createAdminClient } from '@/lib/supabase/admin'
import { lireCatalogue, type Catalogue } from './catalogue'
import { ficheLisible, type Fiche } from './fiche'

type Admin = ReturnType<typeof createAdminClient>

export type StatutDiagnostic = 'demande' | 'generation' | 'a_valider' | 'publie' | 'clos' | 'refuse'
/** Une demande dans l'un de ces états bloque une nouvelle demande du même compte. */
export const STATUTS_EN_COURS: StatutDiagnostic[] = ['demande', 'generation', 'a_valider', 'publie']

/** Au-delà, une génération restée à l'état « generation » est considérée comme perdue. */
export const GENERATION_BLOQUEE_MS = 5 * 60_000

/**
 * Vrai si la ligne est restée à l'état « generation » plus de cinq minutes : l'appel au modèle
 * est perdu (délai maximal : 100 s), un admin peut la reprendre, partir du pack ou la refuser.
 *
 * @example
 * if (estPerimee(ligne)) proposerLaReprise()
 */
export function estPerimee(ligne: { statut: string; updated_at: string }): boolean {
  return ligne.statut === 'generation' && Date.now() - new Date(ligne.updated_at).getTime() > GENERATION_BLOQUEE_MS
}

export const LIBELLES_STATUT: Record<StatutDiagnostic, string> = {
  demande: 'Demande reçue',
  generation: 'Génération en cours',
  a_valider: 'À relire',
  publie: 'Publié',
  clos: 'Clos',
  refuse: 'Refusé',
}

export interface Diagnostic {
  id: string
  company_id: string
  demandeur_id: string | null
  statut: StatutDiagnostic
  code: string | null
  fiche: Fiche
  config: Catalogue | null
  defauts: string[]
  origine_config: 'modele' | 'pack' | null
  modele: string | null
  cout: number | null
  erreur: string | null
  motif_refus: string | null
  genere_le: string | null
  created_at: string
  updated_at: string
}

export const COLONNES_DIAGNOSTIC =
  'id, company_id, demandeur_id, statut, code, fiche, config, defauts, origine_config, modele, cout, erreur, motif_refus, genere_le, created_at, updated_at'

/** La dernière demande d'un compte, ou null. */
export async function lireDerniereDemande(admin: Admin, userId: string): Promise<Diagnostic | null> {
  const { data } = await admin
    .from('company_diagnostics')
    .select(COLONNES_DIAGNOSTIC)
    .eq('demandeur_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
  return ((data ?? [])[0] as Diagnostic | undefined) ?? null
}

/** Toutes les demandes, les plus récentes d'abord (admin). */
export async function lireDiagnostics(admin: Admin): Promise<Diagnostic[]> {
  const { data } = await admin
    .from('company_diagnostics')
    .select(COLONNES_DIAGNOSTIC)
    .order('created_at', { ascending: false })
    .limit(200)
  return (data ?? []) as Diagnostic[]
}

export async function lireDiagnostic(admin: Admin, id: string): Promise<Diagnostic | null> {
  const { data } = await admin.from('company_diagnostics').select(COLONNES_DIAGNOSTIC).eq('id', id).maybeSingle()
  return (data as Diagnostic | null) ?? null
}

/** Ce que le navigateur d'un employé reçoit : ni mots-clés, ni pistes, ni contact. */
export interface QuestionnairePublic {
  code: string
  entreprise: string
  accroche: string
  exemplesFonction: string[]
  interetsLibelles: Record<string, string>
  departements: { id: string; label: string }[]
  taches: { id: string; label: string; d: string[] }[]
}

/**
 * Questionnaire d'un code public. `ferme` : le code existe mais n'accepte plus de réponses.
 *
 * @example
 * const lu = await lireQuestionnairePublic(createAdminClient(), code)
 * if (lu.etat === 'ouvert') afficher(lu.questionnaire)
 */
export async function lireQuestionnairePublic(
  admin: Admin,
  code: string,
): Promise<{ etat: 'ouvert'; questionnaire: QuestionnairePublic } | { etat: 'ferme' } | { etat: 'introuvable' }> {
  const { data } = await admin.from('company_diagnostics').select('statut, fiche, config').eq('code', code).maybeSingle()
  const ligne = data as { statut: StatutDiagnostic; fiche: unknown; config: unknown } | null
  if (!ligne) return { etat: 'introuvable' }
  const catalogue = lireCatalogue(ligne.config)
  if (ligne.statut !== 'publie' || !catalogue || !ficheLisible(ligne.fiche)) return { etat: 'ferme' }
  return {
    etat: 'ouvert',
    questionnaire: {
      code,
      entreprise: ligne.fiche.nom,
      accroche: catalogue.accroche,
      exemplesFonction: catalogue.exemples_fonction,
      interetsLibelles: catalogue.interets_libelles,
      departements: ligne.fiche.departements.map((d) => ({ id: d.id, label: d.label })),
      taches: catalogue.taches.map((t) => ({ id: t.id, label: t.label, d: t.d })),
    },
  }
}
