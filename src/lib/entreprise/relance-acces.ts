import { isEmailConfigured } from '@/lib/email/send'
import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import type { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton } from './bilan-jeton'
import { participantsEntreprise } from './dossier-regles'
import { lireEspacePublie, type EspacePublic } from './ressources-acces'
import type { Espace } from './ressources-regles'
import { lireComptesAJour } from './suivi-acces'
import {
  calculerDestinataires, estReponse, lienValide, peutEnvoyer, resumerReponses, type Decompte, type ReponseRelance, type ResumeReponses,
} from './relance-regles'

/**
 * Lectures des relances après formation. Serveur uniquement, avec la clé
 * de service. Les réponses sont nominatives : elles ne sortent que vers
 * l'admin d'Academy, jamais vers la direction de l'entreprise.
 */

type Admin = ReturnType<typeof createAdminClient>
type Ligne = Record<string, unknown>

const DOUZE_MOIS_MS = 365 * 86_400_000
const chaine = (v: unknown) => (typeof v === 'string' ? v : null)
const entier = (v: unknown) => (typeof v === 'number' ? v : null)

export interface DestinataireAdmin {
  id: string
  relance_id: string
  prenom: string | null
  email: string
  envoye: boolean
  reponse: ReponseRelance | null
  repondu_le: string | null
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
}

const COLONNES_DESTINATAIRE =
  'id, relance_id, prenom, email, envoye, reponse, repondu_le, tache, temps_avant_min, temps_apres_min, question_clinique'

function versDestinataire(l: Ligne): DestinataireAdmin {
  return {
    id: String(l.id),
    relance_id: String(l.relance_id),
    prenom: chaine(l.prenom),
    email: String(l.email ?? ''),
    envoye: l.envoye === true,
    reponse: estReponse(l.reponse) ? l.reponse : null,
    repondu_le: chaine(l.repondu_le),
    tache: chaine(l.tache),
    temps_avant_min: entier(l.temps_avant_min),
    temps_apres_min: entier(l.temps_apres_min),
    question_clinique: chaine(l.question_clinique),
  }
}

export interface EnvoiRelance {
  id: string
  objet: string
  created_at: string
}

export interface ContexteEnvoi {
  decompte: Decompte
  datesEnvois: string[]
  envois: EnvoiRelance[]
  destinataires: DestinataireAdmin[]
}

/** Message affiché quand une lecture échoue : rien n'est envoyé sur une base incomplète. */
export const LECTURE_IMPOSSIBLE = 'Lecture impossible, aucun e-mail envoyé. Réessayez dans un instant.'

/**
 * Une lecture Supabase a échoué. WHY: une erreur prise pour une liste vide
 * ferait écrire à un désinscrit ou à l'équipe, ou autoriserait un 3e envoi.
 */
export class LectureRelanceImpossible extends Error {
  constructor(quoi: string, code: string | undefined) {
    super(`[relances] lecture impossible : ${quoi} (${code ?? 'inconnu'})`)
    this.name = 'LectureRelanceImpossible'
  }
}

function verifier<T extends { error: { code?: string } | null }>(r: T, quoi: string): T {
  if (r.error) throw new LectureRelanceImpossible(quoi, r.error.code)
  return r
}

/**
 * Comptes et adresses de l'équipe Studia (collaborateurs et profils autres que
 * `user`) : jamais relancés. Adresses en minuscules ; les deux listes sont courtes.
 */
async function lireEquipe(admin: Admin): Promise<{ adresses: Set<string>; comptes: Set<string> }> {
  const [profils, fiches] = await Promise.all([
    admin.from('profiles').select('id, email, role').neq('role', 'user').limit(5000),
    admin.from('collaborators').select('user_id, email').limit(5000),
  ])
  verifier(profils, 'profils')
  verifier(fiches, 'collaborateurs')
  const adresses = new Set<string>()
  const comptes = new Set<string>()
  for (const p of (profils.data ?? []) as { id: string | null; email: string | null; role: string | null }[]) {
    if (!p.role || p.role === 'user') continue
    if (p.email) adresses.add(p.email.trim().toLowerCase())
    if (p.id) comptes.add(p.id)
  }
  for (const f of (fiches.data ?? []) as { user_id: string | null; email: string | null }[]) {
    if (f.email) adresses.add(f.email.trim().toLowerCase())
    if (f.user_id) comptes.add(f.user_id)
  }
  return { adresses, comptes }
}

/** Adresses des participants à jour de leur suivi : les relancer n'aurait pas de sens. */
async function lireAdressesAJour(admin: Admin, espaceId: string, dateFormation: string | null, maintenant: number): Promise<Set<string>> {
  const lu = await lireComptesAJour(admin, espaceId, dateFormation, maintenant)
  if (!lu.ok) throw new LectureRelanceImpossible('suivi', lu.code)
  if (lu.comptes.length === 0) return new Set()
  const profils = verifier(await admin.from('profiles').select('email').in('id', lu.comptes), 'profils du suivi')
  return new Set(((profils.data ?? []) as { email: string | null }[]).flatMap((p) => (p.email ? [p.email.trim().toLowerCase()] : [])))
}

/**
 * Tout ce qu'il faut pour décider d'un envoi : destinataires possibles, envois passés, réponses.
 * Lève `LectureRelanceImpossible` si une lecture échoue.
 */
export async function lireContexteEnvoi(admin: Admin, espace: Espace, maintenant: number): Promise<ContexteEnvoi> {
  const lien = verifier(
    await admin.from('company_sessions').select('live_session_id').eq('id', espace.company_session_id).maybeSingle(),
    'session entreprise',
  )
  const liveId = (lien.data as { live_session_id: string | null } | null)?.live_session_id
  const session = liveId
    ? verifier(await admin.from('live_sessions_suivi').select('titre, date_formation, donnees').eq('live_session_id', liveId).maybeSingle(), 'session')
    : { data: null }
  const s = session.data as { titre: string; date_formation: string | null; donnees: DonneesSessionLive | null } | null
  const participants = s ? participantsEntreprise([{ titre: s.titre, date: s.date_formation, donnees: s.donnees }]) : []
  const emails = [...new Set(participants.map((p) => p.email?.trim().toLowerCase()).filter((e): e is string => !!e))]

  const relances = verifier(await admin.from('formation_relances').select('id, objet, created_at').eq('espace_id', espace.id), 'relances')
  const envois = ((relances.data ?? []) as EnvoiRelance[]).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const lignes =
    envois.length > 0
      ? verifier(
          await admin.from('formation_relance_destinataires').select(COLONNES_DESTINATAIRE).in('relance_id', envois.map((e) => e.id)).limit(5000),
          'destinataires',
        )
      : { data: [] }
  const destinataires = ((lignes.data ?? []) as Ligne[]).map(versDestinataire)

  const [desinscrits, equipe, aJour] = await Promise.all([
    emails.length > 0
      ? admin.from('formation_desinscriptions').select('email').in('email', emails).then((r) => verifier(r, 'désinscriptions'))
      : Promise.resolve({ data: [] }),
    lireEquipe(admin),
    lireAdressesAJour(admin, espace.id, s?.date_formation ?? null, maintenant),
  ])
  const decompte = calculerDestinataires(participants, {
    desinscrits: new Set(((desinscrits.data ?? []) as { email: string }[]).map((d) => d.email.toLowerCase())),
    equipe: equipe.adresses,
    comptesEquipe: equipe.comptes,
    ontRepondu: aJour,
  })
  return { decompte, datesEnvois: envois.map((e) => e.created_at), envois, destinataires }
}

/** Ce que la section admin affiche pour un espace. */
export interface SuiviRelance {
  envois: EnvoiRelance[]
  destinataires: DestinataireAdmin[]
  resume: ResumeReponses
  a_envoyer: number
  sans_email: number
  desinscrits: number
  deja_repondu: number
  /** null si un envoi est permis, sinon la raison du refus. */
  blocage: string | null
}

async function lireSuivi(admin: Admin, espace: Espace, maintenant: number): Promise<SuiviRelance> {
  try {
    const c = await lireContexteEnvoi(admin, espace, maintenant)
    const permis = peutEnvoyer(c.datesEnvois, maintenant)
    return {
      envois: c.envois,
      destinataires: c.destinataires,
      resume: resumerReponses(c.destinataires),
      a_envoyer: c.decompte.destinataires.length,
      sans_email: c.decompte.sans_email,
      desinscrits: c.decompte.desinscrits,
      deja_repondu: c.decompte.deja_repondu,
      blocage: !isEmailConfigured()
        ? 'L’envoi d’e-mails n’est pas configuré (RESEND_API_KEY, EMAIL_FROM).'
        : permis.ok ? null : permis.error,
    }
  } catch (e) {
    if (!(e instanceof LectureRelanceImpossible)) throw e
    console.error(e.message)
    return {
      envois: [], destinataires: [], resume: resumerReponses([]), a_envoyer: 0, sans_email: 0, desinscrits: 0, deja_repondu: 0,
      blocage: LECTURE_IMPOSSIBLE,
    }
  }
}

export async function lireSuiviRelances(admin: Admin, espaces: Espace[], maintenant: number): Promise<Record<string, SuiviRelance>> {
  const suivis = await Promise.all(espaces.map((espace) => lireSuivi(admin, espace, maintenant)))
  return Object.fromEntries(espaces.map((espace, i) => [espace.id, suivis[i]]))
}

/** Le participant désigné par son lien personnel. */
export interface DestinataireParticipant {
  id: string
  email: string
  prenom: string | null
  desinscrit: boolean
}

/**
 * Le destinataire et son espace publié, pour un jeton personnel encore
 * valide (60 jours). Lecture seule : ouvrir le lien n'enregistre rien.
 */
export async function lireDestinataireParJeton(
  admin: Admin,
  jeton: unknown,
  maintenant: number,
): Promise<{ destinataire: DestinataireParticipant; espace: EspacePublic } | null> {
  const empreinte = empreinteJeton(jeton)
  if (!empreinte) return null
  const ligne = await admin
    .from('formation_relance_destinataires')
    .select(COLONNES_DESTINATAIRE)
    .eq('jeton_empreinte', empreinte)
    .maybeSingle()
  if (!ligne.data) return null
  const d = versDestinataire(ligne.data as Ligne)
  const relance = await admin.from('formation_relances').select('espace_id, created_at').eq('id', d.relance_id).maybeSingle()
  const r = relance.data as { espace_id: string; created_at: string } | null
  if (!r || !lienValide(r.created_at, maintenant)) return null
  const espace = await lireEspacePublie(admin, r.espace_id)
  if (!espace) return null
  const desinscription = await admin.from('formation_desinscriptions').select('email').eq('email', d.email.toLowerCase()).maybeSingle()
  return {
    espace,
    destinataire: { id: d.id, email: d.email, prenom: d.prenom, desinscrit: !!desinscription.data },
  }
}

/**
 * Le destinataire d'un jeton, pour la seule désinscription. WHY: se désinscrire
 * doit rester possible même après 60 jours ou si l'espace a été dépublié ;
 * cette lecture ne vérifie donc que l'existence de la ligne du jeton.
 */
export async function lireDestinatairePourDesinscription(
  admin: Admin,
  jeton: unknown,
): Promise<{ id: string; email: string; desinscrit: boolean } | null> {
  const empreinte = empreinteJeton(jeton)
  if (!empreinte) return null
  const ligne = await admin.from('formation_relance_destinataires').select('id, email').eq('jeton_empreinte', empreinte).maybeSingle()
  const l = ligne.data as { id: string; email: string | null } | null
  if (!l?.email) return null
  const email = l.email.toLowerCase()
  const desinscription = await admin.from('formation_desinscriptions').select('email').eq('email', email).maybeSingle()
  return { id: String(l.id), email, desinscrit: !!desinscription.data }
}

/**
 * Efface les lignes de destinataires de plus de 12 mois ; renvoie leur nombre.
 * Lève une erreur si Supabase en renvoie une (la tâche nocturne la journalise).
 */
export async function purgerReponsesAnciennes(admin: Admin, maintenant: number): Promise<number> {
  const limite = new Date(maintenant - DOUZE_MOIS_MS).toISOString()
  const { data, error } = await admin.from('formation_relance_destinataires').delete().lt('created_at', limite).select('id')
  if (error) throw new Error(`[relances] purge impossible (${error.code})`)
  return ((data ?? []) as Ligne[]).length
}
