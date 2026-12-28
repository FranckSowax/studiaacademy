'use server'

// ============================================
// Suivi d'un concours — gestes du candidat, sans compte
// ============================================
// Le jeton du lien donne accès à UN dossier. Une pièce n'est acceptée que si
// elle appartient à ce dossier. Le candidat garde ses identifiants : aucune
// action ne demande de mot de passe.

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { aujourdhuiLibreville, dateLongue, joursAvant } from './regles'
import { lireDossier, rafraichirMessages, type Dossier } from './suivi'
import { BUCKET_DOSSIERS, estJetonDossier, etapeDossier, extensionPiece, refusPiece } from './suivi-regles'

type Echec = { ok: false; error: string }
type Resultat = { ok: true } | Echec
const ECHEC: Echec = { ok: false, error: 'Enregistrement impossible. Réessayez dans un instant.' }

async function dossierDuJeton(jeton: unknown): Promise<{ db: ReturnType<typeof createAdminClient>; d: Dossier } | Echec> {
  const introuvable: Echec = { ok: false, error: 'Dossier introuvable. Vérifiez votre lien.' }
  if (!estJetonDossier(jeton)) return introuvable
  if (!(await consumeRateLimit(`dossier-concours:jeton:${jeton}`, RATE_LIMITS.dossierConcoursPerJeton))) {
    return { ok: false, error: 'Trop de demandes. Réessayez plus tard.' }
  }
  const db = createAdminClient()
  const { dossier, erreur } = await lireDossier(db, { jeton })
  if (erreur) return { ok: false, error: 'Service momentanément indisponible. Réessayez dans un instant.' }
  if (!dossier || dossier.arrete) return introuvable
  if (etapeDossier(dossier, aujourdhuiLibreville()) === 'termine') return { ok: false, error: 'Votre dossier est terminé.' }
  return { db, d: dossier }
}

/** Met le dossier à jour, recalcule ses messages et rafraîchit les pages. */
async function enregistrer(jeton: string, preparer: (d: Dossier) => Record<string, unknown> | Echec): Promise<{ ok: true; d: Dossier } | Echec> {
  const acces = await dossierDuJeton(jeton)
  if ('ok' in acces) return acces
  const valeurs = preparer(acces.d)
  if (valeurs.ok === false) return valeurs as Echec
  const { error } = await acces.db.from('concours_dossiers').update(valeurs).eq('id', acces.d.id)
  if (error) return ECHEC
  await terminer(acces.db, acces.d)
  return { ok: true, d: acces.d }
}

async function terminer(db: ReturnType<typeof createAdminClient>, d: Dossier): Promise<void> {
  await rafraichirMessages(db, d.id)
  revalidatePath(`/concours/suivi/${d.jeton}`)
  revalidatePath('/admin/concours')
}

/** Prévient l'équipe ; un WhatsApp perdu ne fait pas échouer le geste. */
async function prevenirEquipe(texte: string): Promise<void> {
  const telephone = process.env.STUDIA_TEAM_PHONE
  if (telephone) await sendWhatsApp(telephone, texte).catch(() => false)
}

const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide.').refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Date invalide.')

const ProfilSchema = z.object({
  date_naissance: dateIso,
  nationalite: z.string().trim().min(2, 'Indiquez votre nationalité.').max(80),
  diplome: z.string().trim().min(2, 'Indiquez votre diplôme le plus élevé.').max(200),
})

/** Le candidat a lu les conditions et déclare son profil ; l'équipe vérifie ensuite. */
export async function confirmerConditions(jeton: string, saisie: z.input<typeof ProfilSchema>): Promise<Resultat> {
  const lu = ProfilSchema.safeParse(saisie)
  if (!lu.success) return { ok: false, error: lu.error.issues[0]?.message ?? 'Formulaire invalide.' }
  const age = joursAvant(aujourdhuiLibreville(), lu.data.date_naissance) / 365.25
  if (age < 10 || age > 100) return { ok: false, error: 'Vérifiez votre date de naissance.' }
  const r = await enregistrer(jeton, () => ({ ...lu.data, conditions_lues_le: new Date().toISOString(), conditions_avis: 'a_verifier' }))
  return r.ok ? { ok: true } : r
}

/** Autorise l'envoi d'une pièce : une URL à usage unique, que le navigateur utilise directement. */
export async function preparerPiece(
  jeton: string,
  pieceId: string,
  fichier: { nom: string; taille: number },
  accord: boolean,
): Promise<{ ok: true; chemin: string; token: string } | Echec> {
  const acces = await dossierDuJeton(jeton)
  if ('ok' in acces) return acces
  const { db, d } = acces
  const piece = d.pieces.find((p) => p.id === pieceId)
  if (!piece || piece.statut === 'sans_objet') return { ok: false, error: 'Pièce introuvable. Rechargez la page.' }
  if (piece.statut === 'validee') return { ok: false, error: 'Cette pièce est déjà validée.' }
  if (!d.consentement_le && accord !== true) return { ok: false, error: 'Donnez votre accord pour la conservation de vos pièces.' }
  const nom = String(fichier?.nom ?? '').trim().slice(-200)
  const refus = refusPiece(nom, Number(fichier?.taille))
  if (refus) return { ok: false, error: refus }

  if (!d.consentement_le) {
    const { error } = await db.from('concours_dossiers').update({ consentement_le: new Date().toISOString() }).eq('id', d.id)
    if (error) return ECHEC
  }
  const chemin = `${d.id}/${randomUUID()}.${extensionPiece(nom)}`
  const { error } = await db.from('concours_dossier_pieces').update({ chemin_attente: chemin, nom_attente: nom }).eq('id', piece.id)
  if (error) return ECHEC
  const { data } = await db.storage.from(BUCKET_DOSSIERS).createSignedUploadUrl(chemin)
  return data ? { ok: true, chemin, token: data.token } : ECHEC
}

/** Vérifie dans le stockage que la pièce est arrivée, puis remplace l'ancienne version. */
export async function confirmerPiece(jeton: string, pieceId: string): Promise<Resultat> {
  const acces = await dossierDuJeton(jeton)
  if ('ok' in acces) return acces
  const { db, d } = acces
  if (!d.pieces.some((p) => p.id === pieceId)) return { ok: false, error: 'Pièce introuvable. Rechargez la page.' }
  const [{ data: p }, { data: presents, error }] = await Promise.all([
    db.from('concours_dossier_pieces').select('chemin, chemin_attente, nom_attente, statut').eq('id', pieceId).maybeSingle(),
    db.storage.from(BUCKET_DOSSIERS).list(d.id, { limit: 200 }),
  ])
  if (!p || error) return ECHEC
  if (!p.chemin_attente || !presents?.some((o) => `${d.id}/${o.name}` === p.chemin_attente)) {
    return { ok: false, error: 'Le fichier n’est pas arrivé. Réessayez.' }
  }
  // WHY: la condition sur le statut évite d'écraser une validation faite pendant l'envoi.
  const { data: ecrites } = await db
    .from('concours_dossier_pieces')
    .update({
      chemin: p.chemin_attente,
      nom_fichier: p.nom_attente,
      chemin_attente: null,
      nom_attente: null,
      statut: 'recue',
      commentaire: null,
      recue_le: new Date().toISOString(),
    })
    .eq('id', pieceId)
    .eq('chemin_attente', p.chemin_attente)
    .in('statut', ['a_fournir', 'recue', 'a_refaire'])
    .select('id')
  if (ecrites?.length !== 1) return { ok: false, error: 'Cette pièce a changé entre-temps. Rechargez la page.' }
  if (p.chemin) await db.storage.from(BUCKET_DOSSIERS).remove([p.chemin as string])
  await terminer(db, d)
  return { ok: true }
}

/** Le candidat choisit de s'inscrire seul avec le guide. */
export async function choisirSeul(jeton: string): Promise<Resultat> {
  const r = await enregistrer(jeton, () => ({ mode_inscription: 'seul', rdv_souhait: null, rdv_le: null }))
  return r.ok ? { ok: true } : r
}

/** Demande un rendez-vous sur place ; l'équipe fixe l'heure. */
export async function demanderRdv(jeton: string, jour: string, moment: string): Promise<Resultat> {
  const lu = dateIso.safeParse(jour)
  if (!lu.success || !['matin', 'après-midi'].includes(moment)) return { ok: false, error: 'Choisissez un jour et un moment.' }
  const dans = joursAvant(lu.data, aujourdhuiLibreville())
  if (dans < 1 || dans > 90) return { ok: false, error: 'Choisissez un jour à partir de demain, dans les 3 mois.' }
  if (new Date(`${lu.data}T12:00:00Z`).getUTCDay() === 0) return { ok: false, error: 'Nous sommes fermés le dimanche.' }
  const souhait = `${dateLongue(lu.data)}, ${moment}`
  const r = await enregistrer(jeton, () => ({ mode_inscription: 'rdv', rdv_souhait: souhait, rdv_le: null }))
  if (!r.ok) return r
  await prevenirEquipe(`${r.d.nom} demande un rendez-vous pour son inscription (${r.d.concours.intitule}) : ${souhait}. À confirmer dans Admin, Concours > Suivi.`)
  return { ok: true }
}

/** Le candidat déclare son inscription faite, avec son numéro de dossier et sa date d'épreuve s'il les a. */
export async function declarerInscription(jeton: string, numero: string, dateEpreuve: string): Promise<Resultat> {
  const n = typeof numero === 'string' ? numero.trim().slice(0, 80) : ''
  if (dateEpreuve && !dateIso.safeParse(dateEpreuve).success) return { ok: false, error: 'Date d’épreuve invalide.' }
  const r = await enregistrer(jeton, (d) =>
    d.inscrit_le
      ? { ok: false, error: 'Votre inscription est déjà notée.' }
      : { inscrit_le: new Date().toISOString(), numero_dossier: n || null, date_epreuve_perso: dateEpreuve || null, rdv_le: null, rdv_souhait: null },
  )
  if (!r.ok) return r
  await createAdminClient().from('concours_inscriptions').update({ statut: 'inscrite_concours', updated_at: new Date().toISOString() }).eq('id', r.d.inscription_id)
  await prevenirEquipe(`${r.d.nom} a terminé son inscription : ${r.d.concours.intitule}.`)
  return { ok: true }
}

/** Arrête ou reprend les messages WhatsApp du suivi. */
export async function reglerMessages(jeton: string, stop: boolean): Promise<Resultat> {
  const r = await enregistrer(jeton, () => ({ messages_stop: stop === true }))
  return r.ok ? { ok: true } : r
}
