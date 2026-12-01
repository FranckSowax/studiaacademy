'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { notifierCollaborateur } from './notifications'
import { notificationPaiement, notificationRemuneration } from './notifications-regles'
import { lireFicheFormateur, lireFichesFormateurs, messageErreur } from './remuneration'
import {
  animateurDeSession,
  lireMontant,
  transitionPermise,
  validerDatePaiement,
  validerLigneLibre,
  type StatutRemuneration,
} from './remuneration-regles'
import { aujourdhuiLibreville } from './sessions'

/**
 * Actions de l'admin sur les rémunérations des formateurs. Chacune commence
 * par requireAdmin() : un compte non admin est renvoyé avant toute lecture.
 * Les montants et statuts ne viennent jamais du formateur.
 */

type Echec = { ok: false; error: string }
type Resultat = { ok: true } | Echec
type Admin = ReturnType<typeof createAdminClient>

const TABLE = 'formateur_remunerations'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DEJA_REMUNEREE = 'Cette session a déjà une rémunération.'
const FORMATEUR_INTROUVABLE: Echec = { ok: false, error: 'Formateur introuvable.' }
const LIGNE_INTROUVABLE: Echec = { ok: false, error: 'Ligne introuvable.' }

function revalider(collaboratorId: string) {
  revalidatePath('/admin/formateurs')
  revalidatePath(`/admin/formateurs/${collaboratorId}`)
  revalidatePath('/professeur', 'layout')
}

/**
 * Prévient le formateur sans jamais faire échouer l'action.
 * WHY: la ligne est enregistrée ; une notification perdue se rattrape, un
 * paiement noté deux fois non.
 */
async function prevenir(admin: Admin, collaboratorId: string, contenu: Parameters<typeof notifierCollaborateur>[2]) {
  await notifierCollaborateur(admin, collaboratorId, contenu).catch(() => false)
}

async function inserer(admin: Admin, valeurs: Record<string, unknown>): Promise<Resultat> {
  const { error } = await admin.from(TABLE).insert(valeurs)
  if (!error) return { ok: true }
  // WHY: l'index unique partiel tranche entre deux enregistrements simultanés.
  if (error.code === '23505') return { ok: false, error: DEJA_REMUNEREE }
  console.error(`[remuneration] enregistrement impossible: ${error.code ?? ''}`)
  return { ok: false, error: messageErreur(error.code) }
}

/** Fiche à qui revient la session, d'après Studia Live puis l'attribution ; null si la session est inconnue. */
async function animateurDe(admin: Admin, liveSessionId: string): Promise<{ titre: string; date: string | null; animateur: string | null } | null> {
  const [suivi, attribution, fiches] = await Promise.all([
    admin
      .from('live_sessions_suivi')
      .select('titre, date_formation, animateur:donnees->formateur->>email' as '*')
      .eq('live_session_id', liveSessionId)
      .is('supprimee_live_le', null)
      .maybeSingle(),
    admin.from('live_sessions_attributions').select('collaborator_id').eq('live_session_id', liveSessionId).maybeSingle(),
    lireFichesFormateurs(admin),
  ])
  const session = suivi.data as unknown as { titre: string; date_formation: string | null; animateur: string | null } | null
  if (!session) return null
  const attribueA = (attribution.data as { collaborator_id: string } | null)?.collaborator_id ?? null
  return {
    titre: session.titre,
    date: session.date_formation,
    animateur: animateurDeSession({ emailAnimateur: session.animateur, attribueA }, fiches.fiches),
  }
}

/**
 * Enregistre le forfait d'une session Studia Live animée par ce formateur.
 * Une seule ligne active par session.
 *
 * @example
 * const r = await enregistrerRemunerationSession(collaboratorId, sessionId, '25 000')
 */
export async function enregistrerRemunerationSession(collaboratorId: string, liveSessionId: string, montantSaisi: string | number): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!UUID.test(collaboratorId)) return FORMATEUR_INTROUVABLE
  if (!UUID.test(liveSessionId)) return { ok: false, error: 'Session introuvable.' }
  const montant = lireMontant(montantSaisi)
  if (!montant.ok) return montant

  const admin = createAdminClient()
  if (!(await lireFicheFormateur(admin, collaboratorId))) return FORMATEUR_INTROUVABLE
  const session = await animateurDe(admin, liveSessionId)
  if (!session) return { ok: false, error: 'Session introuvable.' }
  if (session.animateur !== collaboratorId) return { ok: false, error: 'Cette session n’a pas été animée par ce formateur.' }

  const existante = await admin.from(TABLE).select('id').eq('live_session_id', liveSessionId).neq('statut', 'annule').limit(1)
  if (existante.error) return { ok: false, error: messageErreur(existante.error.code) }
  if ((existante.data ?? []).length > 0) return { ok: false, error: DEJA_REMUNEREE }

  const resultat = await inserer(admin, {
    collaborator_id: collaboratorId,
    live_session_id: liveSessionId,
    libelle: session.titre,
    date_prestation: session.date,
    montant: montant.montant,
    cree_par: userId,
  })
  if (!resultat.ok) return resultat
  await prevenir(admin, collaboratorId, notificationRemuneration(montant.montant, session.titre))
  revalider(collaboratorId)
  return { ok: true }
}

/**
 * Ajoute une ligne libre (présentiel, préparation, prime).
 *
 * @example
 * await ajouterLigneLibre(collaboratorId, { libelle: 'Prime', date: '2026-11-30', montant: '10 000' })
 */
export async function ajouterLigneLibre(
  collaboratorId: string,
  saisie: { libelle: string; date: string; montant: string | number },
): Promise<Resultat> {
  const { userId } = await requireAdmin()
  if (!UUID.test(collaboratorId)) return FORMATEUR_INTROUVABLE
  const valide = validerLigneLibre(saisie)
  if (!valide.ok) return valide

  const admin = createAdminClient()
  if (!(await lireFicheFormateur(admin, collaboratorId))) return FORMATEUR_INTROUVABLE
  const { libelle, date, montant } = valide.ligne
  const resultat = await inserer(admin, {
    collaborator_id: collaboratorId,
    live_session_id: null,
    libelle,
    date_prestation: date,
    montant,
    cree_par: userId,
  })
  if (!resultat.ok) return resultat
  await prevenir(admin, collaboratorId, notificationRemuneration(montant, libelle))
  revalider(collaboratorId)
  return { ok: true }
}

interface LigneLue {
  id: string
  collaborator_id: string
  statut: StatutRemuneration
  montant: number
  libelle: string
}

/**
 * Change le statut d'une ligne si la transition est permise. L'écriture est
 * conditionnée au statut lu : deux admins qui cliquent en même temps ne
 * passent pas tous les deux.
 */
async function changerStatut(
  id: string,
  vers: StatutRemuneration,
  valeurs: Record<string, unknown>,
): Promise<{ ok: true; ligne: LigneLue; admin: Admin } | { ok: false; error: string }> {
  if (!UUID.test(id)) return LIGNE_INTROUVABLE
  const admin = createAdminClient()
  const lue = await admin.from(TABLE).select('id, collaborator_id, statut, montant, libelle').eq('id', id).maybeSingle()
  if (lue.error) return { ok: false, error: messageErreur(lue.error.code) }
  const ligne = lue.data as LigneLue | null
  if (!ligne) return LIGNE_INTROUVABLE
  if (!transitionPermise(ligne.statut, vers)) return { ok: false, error: 'Cette ligne ne peut pas changer de cette façon.' }

  const { data, error } = await admin.from(TABLE).update({ statut: vers, ...valeurs }).eq('id', id).eq('statut', ligne.statut).select('id')
  if (error) return { ok: false, error: messageErreur(error.code) }
  if ((data ?? []).length === 0) return { ok: false, error: 'Cette ligne a changé entre-temps. Rechargez la page.' }
  revalider(ligne.collaborator_id)
  return { ok: true, ligne, admin }
}

/**
 * Note qu'une ligne à payer a été payée (date du jour par défaut, référence facultative).
 *
 * @example
 * await marquerPaye(id, { date: '', reference: 'VIR-2026-118' })
 */
export async function marquerPaye(id: string, saisie: { date: string; reference: string }): Promise<Resultat> {
  await requireAdmin()
  const paiement = validerDatePaiement(saisie, aujourdhuiLibreville())
  if (!paiement.ok) return paiement
  const r = await changerStatut(id, 'paye', { paye_le: paiement.date, reference_paiement: paiement.reference })
  if (!r.ok) return r
  await prevenir(r.admin, r.ligne.collaborator_id, notificationPaiement(r.ligne.montant, r.ligne.libelle))
  return { ok: true }
}

/** Annule le paiement d'une ligne payée : elle repasse à payer. */
export async function annulerPaiement(id: string): Promise<Resultat> {
  await requireAdmin()
  const r = await changerStatut(id, 'a_payer', { paye_le: null, reference_paiement: null })
  return r.ok ? { ok: true } : r
}

/**
 * Annule une ligne saisie par erreur. Elle disparaît chez le formateur et
 * reste grisée dans l'historique de l'admin ; elle ne change plus ensuite.
 */
export async function annulerRemuneration(id: string): Promise<Resultat> {
  await requireAdmin()
  const r = await changerStatut(id, 'annule', {})
  return r.ok ? { ok: true } : r
}
