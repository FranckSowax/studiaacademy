// ============================================
// Dépôt de formations — lectures et écritures serveur (service_role)
// ============================================
// L'appelant a vérifié les droits : requireAdmin(), lireAccesFormateur(), le
// jeton de suivi du dossier, ou la clé des agents.

import { getAppConfig } from '@/lib/config/app-config'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  BUCKET_DEPOTS,
  CONDITIONS_VIDES,
  estATraiter,
  LIBELLES_STATUT_DEPOT,
  partFormateur,
  transitionDepotPermise,
  type ConditionsFormateur,
  type FicheEtude,
  type FormuleDepot,
  type LocauxMode,
  type ModaliteDepot,
  type StatutDepot,
} from './depots-regles'
import { INDISPONIBLE } from './remuneration'

type Admin = ReturnType<typeof createAdminClient>

export const MIGRATION_DEPOTS = 'Appliquez la migration 20270101120000_formateur_depots.sql pour activer cette page.'
export const MIGRATION_PARCOURS = 'Appliquez la migration 20270102120000_formateur_entretien_essai.sql pour activer cette étape.'
/** Colonne absente, ou étape refusée par l'ancienne règle de la table. */
const PARCOURS_ABSENT = new Set(['42703', 'PGRST204', '23514'])
export const erreurDe = (code: string | undefined) =>
  TABLE_ABSENTE.has(code ?? '') ? MIGRATION_DEPOTS : PARCOURS_ABSENT.has(code ?? '') ? MIGRATION_PARCOURS : INDISPONIBLE

export interface Depot {
  id: string
  jeton: string
  statut: StatutDepot
  src: string | null
  nom: string
  telephone: string
  email: string | null
  ville: string | null
  presentation: string | null
  titre: string
  domaine: string | null
  description: string
  public_vise: string | null
  duree: string | null
  disponibilites?: string | null
  prix_souhaite_fcfa: number | null
  formule: FormuleDepot
  modalites: ModaliteDepot[]
  lien_support: string | null
  droits_confirmes_le: string
  prix_vente_fcfa: number | null
  part_en_ligne_pct: number | null
  part_presentiel_pct: number | null
  locaux_mode: LocauxMode | null
  locaux_tarif_fcfa: number | null
  accord_precisions: string | null
  accord_propose_le: string | null
  /** Date de signature du protocole. */
  accord_accepte_le: string | null
  // Absents tant que la migration 20270102120000 n'est pas appliquée.
  entretien_le?: string | null
  relecture_lien?: string | null
  validation_le?: string | null
  retour_formateur: string | null
  motif_refus: string | null
  etude: FicheEtude | null
  collaborator_id: string | null
  generation_id: string | null
  formation_id: string | null
  en_ligne_le: string | null
  created_at: string
  updated_at: string
}

export interface DocumentDepot {
  id: string
  chemin: string
  nom: string
  taille: number | null
}

export interface EvenementDepot {
  id: string
  auteur: 'formateur' | 'admin' | 'agent'
  type: 'statut' | 'note'
  texte: string
  created_at: string
}

/** Lien personnel de suivi, à envoyer au formateur. */
export const lienSuivi = (jeton: string) => `${getAppConfig().brand.siteUrl}/formateurs/suivi/${jeton}`

/** Conditions par défaut ; vides si rien n'est saisi ou si la table manque. */
export async function lireConditions(admin: Admin): Promise<{ conditions: ConditionsFormateur; erreur: string | null }> {
  const { data, error } = await admin
    .from('formateur_conditions')
    .select('part_en_ligne_pct, part_presentiel_pct, locaux_mode, locaux_tarif_fcfa, locaux_precision, versement, afficher_public')
    .maybeSingle()
  if (error) return { conditions: CONDITIONS_VIDES, erreur: erreurDe(error.code) }
  return { conditions: (data as ConditionsFormateur | null) ?? CONDITIONS_VIDES, erreur: null }
}

const LISTE_MAX = 500

/** Dossiers, les plus récents d'abord. */
export async function lireDepots(
  admin: Admin,
  filtres: { statut?: StatutDepot; depuis?: string; collaboratorId?: string } = {},
): Promise<{ depots: Depot[]; erreur: string | null }> {
  let requete = admin.from('formateur_depots').select('*')
  if (filtres.statut) requete = requete.eq('statut', filtres.statut)
  if (filtres.depuis) requete = requete.gte('updated_at', filtres.depuis)
  if (filtres.collaboratorId) requete = requete.eq('collaborator_id', filtres.collaboratorId)
  const { data, error } = await requete.order('created_at', { ascending: false }).limit(LISTE_MAX)
  if (error) return { depots: [], erreur: erreurDe(error.code) }
  return { depots: (data ?? []) as Depot[], erreur: null }
}

/** Un dossier par identifiant ou par jeton de suivi. Une panne n'est pas un dossier absent. */
export async function lireDepot(
  admin: Admin,
  cle: { id: string } | { jeton: string },
): Promise<{ depot: Depot | null; erreur: string | null }> {
  const [colonne, valeur] = 'id' in cle ? ['id', cle.id] : ['jeton', cle.jeton]
  const { data, error } = await admin.from('formateur_depots').select('*').eq(colonne, valeur).maybeSingle()
  if (error) return { depot: null, erreur: erreurDe(error.code) }
  return { depot: data as Depot | null, erreur: null }
}

/** Documents bien arrivés dans le bucket. */
export async function lireDocuments(admin: Admin, depotId: string): Promise<{ documents: DocumentDepot[]; erreur: string | null }> {
  const { data, error } = await admin
    .from('formateur_depot_documents')
    .select('id, chemin, nom, taille')
    .eq('depot_id', depotId)
    .eq('recu', true)
    .order('created_at')
  if (error) return { documents: [], erreur: erreurDe(error.code) }
  return { documents: (data ?? []) as DocumentDepot[], erreur: null }
}

/** Liens de lecture temporaires, dans l'ordre des documents (null si un lien échoue). */
export async function signerDocuments(admin: Admin, documents: DocumentDepot[], secondes: number): Promise<(string | null)[]> {
  if (documents.length === 0) return []
  const { data } = await admin.storage.from(BUCKET_DEPOTS).createSignedUrls(documents.map((d) => d.chemin), secondes)
  return documents.map((d) => data?.find((s) => s.path === d.chemin)?.signedUrl ?? null)
}

export async function lireEvenements(admin: Admin, depotId: string): Promise<EvenementDepot[]> {
  const { data } = await admin
    .from('formateur_depot_evenements')
    .select('id, auteur, type, texte, created_at')
    .eq('depot_id', depotId)
    .order('created_at', { ascending: false })
    .limit(200)
  return (data ?? []) as EvenementDepot[]
}

/** Ajoute une ligne à l'historique. Son échec ne fait pas échouer l'action. */
export async function noterEvenement(
  admin: Admin,
  depotId: string,
  e: Pick<EvenementDepot, 'auteur' | 'type' | 'texte'>,
): Promise<boolean> {
  const { error } = await admin.from('formateur_depot_evenements').insert({ depot_id: depotId, ...e })
  if (error) console.error(`[depots] historique non enregistré: ${error.code ?? ''}`)
  return !error
}

/**
 * Change l'étape d'un dossier si la transition est permise.
 * WHY: l'écriture porte sur le statut lu ; deux gestes simultanés (admin,
 * formateur, agent) ne passent pas tous les deux.
 *
 * @example
 * await changerStatutDepot(admin, depot, 'etude', 'admin')
 */
export async function changerStatutDepot(
  admin: Admin,
  depot: Pick<Depot, 'id' | 'statut'>,
  vers: StatutDepot,
  auteur: EvenementDepot['auteur'],
  valeurs: Partial<Depot> = {},
  detail?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!transitionDepotPermise(depot.statut, vers)) {
    return { ok: false, error: `Un dossier « ${LIBELLES_STATUT_DEPOT[depot.statut]} » ne peut pas passer à « ${LIBELLES_STATUT_DEPOT[vers]} ».` }
  }
  const { data, error } = await admin
    .from('formateur_depots')
    .update({ ...valeurs, statut: vers })
    .eq('id', depot.id)
    .eq('statut', depot.statut)
    .select('id')
  if (error) {
    console.error(`[depots] changement d'étape impossible: ${error.code ?? ''}`)
    return { ok: false, error: erreurDe(error.code) }
  }
  if ((data ?? []).length === 0) return { ok: false, error: 'Ce dossier a changé entre-temps. Rechargez la page.' }
  await noterEvenement(admin, depot.id, {
    auteur,
    type: 'statut',
    texte: (detail ? `${LIBELLES_STATUT_DEPOT[vers]} — ${detail}` : LIBELLES_STATUT_DEPOT[vers]).slice(0, 2000),
  })
  return { ok: true }
}

/** Dossiers qui attendent un geste de l'équipe ; 0 si la lecture échoue (compteur du menu). */
export async function compterDepotsATraiter(admin: Admin = createAdminClient()): Promise<number> {
  const { data, error } = await admin
    .from('formateur_depots')
    .select('statut, retour_formateur')
    .in('statut', ['recu', 'etude', 'accord_accepte', 'preparation', 'valide'])
  if (error) return 0
  return ((data ?? []) as Pick<Depot, 'statut' | 'retour_formateur'>[]).filter(estATraiter).length
}

export interface VentesCanal {
  nombre: number
  total: number
  part: number
}

export interface VentesDepot extends VentesCanal {
  /** Inscriptions en ligne payées. */
  enLigne: VentesCanal
  /** Réservations en salle payées. */
  presentiel: VentesCanal
  /** Déjà enregistré en rémunération (à payer ou payé). */
  enregistre: number
  reste: number
}

type LigneVente = { payment_amount_fcfa: number | null }

function compterVentes(lignes: unknown, pct: number | null): VentesCanal {
  const montants = ((lignes ?? []) as LigneVente[]).map((l) => l.payment_amount_fcfa ?? 0).filter((m) => m > 0)
  const total = montants.reduce((s, m) => s + m, 0)
  return { nombre: montants.length, total, part: partFormateur(total, pct ?? 0) }
}

/**
 * Ventes d'une formation déposée : accès ouverts et réservations confirmées
 * dont le montant est connu, en ligne et en salle. Les cadeaux activés y sont
 * (leur montant est porté par l'accès ouvert) ; un accès retiré n'y est plus.
 *
 * @example
 * const { ventes } = await lireVentes(admin, depot)
 */
export async function lireVentes(
  admin: Admin,
  depot: Pick<Depot, 'id' | 'formation_id' | 'part_en_ligne_pct' | 'part_presentiel_pct'>,
): Promise<{ ventes: VentesDepot; erreur: string | null }> {
  const zero = { nombre: 0, total: 0, part: 0 }
  const vide = { ...zero, enLigne: zero, presentiel: zero, enregistre: 0, reste: 0 }
  if (!depot.formation_id) return { ventes: vide, erreur: null }
  const [acces, dates, remunerations] = await Promise.all([
    admin.from('formation_enrollments').select('payment_amount_fcfa').eq('formation_id', depot.formation_id).in('status', ['active', 'completed']),
    admin.from('presentiel_sessions').select('id').eq('formation_id', depot.formation_id),
    admin.from('formateur_remunerations').select('montant').eq('depot_id', depot.id).neq('statut', 'annule'),
  ])
  const erreur = acces.error ?? dates.error ?? remunerations.error
  if (erreur) return { ventes: vide, erreur: erreurDe(erreur.code) }
  const ids = ((dates.data ?? []) as { id: string }[]).map((d) => d.id)
  const salle = ids.length
    ? await admin.from('presentiel_reservations').select('payment_amount_fcfa').in('session_id', ids).eq('status', 'confirmed')
    : { data: [], error: null }
  if (salle.error) return { ventes: vide, erreur: erreurDe(salle.error.code) }

  const enLigne = compterVentes(acces.data, depot.part_en_ligne_pct)
  const presentiel = compterVentes(salle.data, depot.part_presentiel_pct)
  const part = enLigne.part + presentiel.part
  const enregistre = ((remunerations.data ?? []) as { montant: number }[]).reduce((s, l) => s + l.montant, 0)
  return {
    ventes: {
      nombre: enLigne.nombre + presentiel.nombre,
      total: enLigne.total + presentiel.total,
      part,
      enLigne,
      presentiel,
      enregistre,
      reste: Math.max(0, part - enregistre),
    },
    erreur: null,
  }
}
