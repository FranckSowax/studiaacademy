'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { ecarterMessage, ecrireModeEnvoi, envoyerMessage, lireDossier, ouvrirDossier, rafraichirMessages } from './suivi'
import { STATUTS_PIECE } from './suivi-regles'

/** Gestes de l'équipe sur le suivi des inscrits (/admin/concours, onglet Suivi). Chaque action commence par requireAdmin(). */

type Resultat = { ok: true } | { ok: false; error: string }
const INVALIDE: Resultat = { ok: false, error: 'Demande invalide.' }
const IMPOSSIBLE: Resultat = { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }

const uuid = z.string().uuid()
const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const texte = (max: number) => z.string().trim().max(max).transform((v) => v || null)

async function finir(db: ReturnType<typeof createAdminClient>, dossierId: string): Promise<Resultat> {
  await rafraichirMessages(db, dossierId)
  revalidatePath('/admin/concours')
  revalidatePath('/concours/suivi/[jeton]', 'page')
  return { ok: true }
}

/** Ouvre le suivi d'une demande réglée autrement qu'en ligne (espèces, virement). */
export async function ouvrirSuivi(inscriptionId: string): Promise<Resultat> {
  await requireAdmin()
  if (!uuid.safeParse(inscriptionId).success) return INVALIDE
  const db = createAdminClient()
  const r = await ouvrirDossier(db, inscriptionId)
  if (!r.id) return { ok: false, error: r.erreur ?? 'Ouverture impossible.' }
  return finir(db, r.id)
}

/** Valide une pièce, la demande à nouveau, ou la dit sans objet pour ce candidat. */
export async function reglerPiece(dossierId: string, pieceId: string, statut: string, commentaire: string): Promise<Resultat> {
  await requireAdmin()
  const p = z.object({ d: uuid, id: uuid, statut: z.enum(STATUTS_PIECE), commentaire: texte(300) }).safeParse({ d: dossierId, id: pieceId, statut, commentaire })
  if (!p.success) return INVALIDE
  if (p.data.statut === 'a_refaire' && !p.data.commentaire) return { ok: false, error: 'Dites au candidat ce qu’il faut corriger.' }
  const db = createAdminClient()
  const { data } = await db
    .from('concours_dossier_pieces')
    .update({ statut: p.data.statut, commentaire: p.data.commentaire, revue_le: new Date().toISOString() })
    .eq('id', p.data.id)
    .eq('dossier_id', p.data.d)
    .select('id')
  return data?.length === 1 ? finir(db, p.data.d) : IMPOSSIBLE
}

/** Ajoute une pièce propre à ce candidat. */
export async function ajouterPiece(dossierId: string, intitule: string): Promise<Resultat> {
  await requireAdmin()
  const nom = z.string().trim().min(2).max(300).safeParse(intitule)
  if (!uuid.safeParse(dossierId).success || !nom.success) return INVALIDE
  const db = createAdminClient()
  const { dossier } = await lireDossier(db, { id: dossierId })
  if (!dossier) return IMPOSSIBLE
  const rang = Math.max(0, ...dossier.pieces.map((p) => p.rang)) + 1
  const { error } = await db.from('concours_dossier_pieces').insert({ dossier_id: dossierId, rang, intitule: nom.data })
  return error ? IMPOSSIBLE : finir(db, dossierId)
}

const GesteSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('conditions'), avis: z.enum(['a_verifier', 'ok', 'non_remplies']), note: texte(500) }),
  // Heure saisie à Libreville (« 2027-01-12T10:00 ») ; vide = annulé.
  z.object({ type: z.literal('rdv'), quand: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)]) }),
  z.object({ type: z.literal('mode'), mode: z.enum(['seul', 'rdv', 'studia']) }),
  z.object({ type: z.literal('inscrit'), oui: z.boolean(), numero: texte(80) }),
  z.object({ type: z.literal('epreuve'), date: z.union([z.literal(''), dateIso]) }),
  z.object({ type: z.literal('resultat'), resultat: z.enum(['', 'admis', 'non_admis']) }),
  z.object({ type: z.literal('cloture'), oui: z.boolean() }),
  z.object({ type: z.literal('messages'), stop: z.boolean() }),
])
export type GesteDossier = z.input<typeof GesteSchema>

function valeursDe(g: z.output<typeof GesteSchema>): Record<string, unknown> {
  const maintenant = new Date().toISOString()
  switch (g.type) {
    case 'conditions':
      return { conditions_avis: g.avis, conditions_note: g.note, conditions_revue_le: maintenant }
    case 'rdv':
      return g.quand ? { mode_inscription: 'rdv', rdv_le: new Date(`${g.quand}:00+01:00`).toISOString(), rdv_souhait: null } : { rdv_le: null, rdv_souhait: null }
    case 'mode':
      return { mode_inscription: g.mode }
    case 'inscrit':
      return g.oui ? { inscrit_le: maintenant, numero_dossier: g.numero } : { inscrit_le: null }
    case 'epreuve':
      return { date_epreuve_perso: g.date || null }
    case 'resultat':
      return g.resultat ? { resultat: g.resultat, clos_le: maintenant } : { resultat: null, clos_le: null }
    case 'cloture':
      return { clos_le: g.oui ? maintenant : null }
    case 'messages':
      return { messages_stop: g.stop }
  }
}

/** Fait avancer un dossier. */
export async function majDossier(dossierId: string, geste: GesteDossier): Promise<Resultat> {
  await requireAdmin()
  const g = GesteSchema.safeParse(geste)
  if (!uuid.safeParse(dossierId).success || !g.success) return INVALIDE
  if (g.data.type === 'conditions' && g.data.avis === 'non_remplies' && !g.data.note) return { ok: false, error: 'Dites au candidat quel point pose problème.' }
  const db = createAdminClient()
  const { data } = await db.from('concours_dossiers').update(valeursDe(g.data)).eq('id', dossierId).select('inscription_id')
  if (data?.length !== 1) return IMPOSSIBLE
  if (g.data.type === 'inscrit') {
    await db
      .from('concours_inscriptions')
      .update({ statut: g.data.oui ? 'inscrite_concours' : 'dossier_en_cours', updated_at: new Date().toISOString() })
      .eq('id', data[0].inscription_id)
  }
  return finir(db, dossierId)
}

/** Date des résultats de la fiche : vaut pour tous les candidats de ce concours. */
export async function fixerDateResultats(dossierId: string, concoursId: string, date: string): Promise<Resultat> {
  await requireAdmin()
  if (!uuid.safeParse(dossierId).success || !uuid.safeParse(concoursId).success || (date && !dateIso.safeParse(date).success)) return INVALIDE
  const db = createAdminClient()
  const { error } = await db.from('concours').update({ date_resultats: date || null, updated_at: new Date().toISOString() }).eq('id', concoursId)
  // Les autres candidats du même concours sont mis à jour au passage horaire.
  return error ? IMPOSSIBLE : finir(db, dossierId)
}

export async function envoyerMessageSuivi(dossierId: string, messageId: string): Promise<Resultat> {
  await requireAdmin()
  if (!uuid.safeParse(dossierId).success || !uuid.safeParse(messageId).success) return INVALIDE
  const db = createAdminClient()
  const r = await envoyerMessage(db, dossierId, messageId)
  await finir(db, dossierId)
  return r
}

export async function ecarterMessageSuivi(dossierId: string, messageId: string): Promise<Resultat> {
  await requireAdmin()
  if (!uuid.safeParse(dossierId).success || !uuid.safeParse(messageId).success) return INVALIDE
  const db = createAdminClient()
  return (await ecarterMessage(db, dossierId, messageId)) ? finir(db, dossierId) : IMPOSSIBLE
}

/** Envoi automatique des messages du suivi, ou validation un par un. */
export async function reglerEnvoiSuivi(auto: boolean): Promise<Resultat> {
  await requireAdmin()
  if (!(await ecrireModeEnvoi(createAdminClient(), auto === true ? 'auto' : 'validation'))) return IMPOSSIBLE
  revalidatePath('/admin/concours')
  return { ok: true }
}
