import { isEmailConfigured } from '@/lib/email/send'
import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import type { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton } from './bilan-jeton'
import { participantsEntreprise } from './dossier-regles'
import { lireEspacePublie, type EspacePublic } from './ressources-acces'
import type { Espace } from './ressources-regles'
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

/** Adresses appartenant à l'équipe Studia : jamais relancées. */
async function adressesEquipe(admin: Admin, emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set()
  const [profils, fiches] = await Promise.all([
    admin.from('profiles').select('email, role').in('email', emails),
    admin.from('collaborators').select('email').in('email', emails),
  ])
  const equipe = new Set<string>()
  for (const p of (profils.data ?? []) as { email: string | null; role: string | null }[]) {
    if (p.email && p.role && p.role !== 'user') equipe.add(p.email.toLowerCase())
  }
  for (const f of (fiches.data ?? []) as { email: string | null }[]) if (f.email) equipe.add(f.email.toLowerCase())
  return equipe
}

/** Tout ce qu'il faut pour décider d'un envoi : destinataires possibles, envois passés, réponses. */
export async function lireContexteEnvoi(admin: Admin, espace: Espace): Promise<ContexteEnvoi> {
  const lien = await admin.from('company_sessions').select('live_session_id').eq('id', espace.company_session_id).maybeSingle()
  const liveId = (lien.data as { live_session_id: string | null } | null)?.live_session_id
  const session = liveId
    ? await admin.from('live_sessions_suivi').select('titre, date_formation, donnees').eq('live_session_id', liveId).maybeSingle()
    : { data: null }
  const s = session.data as { titre: string; date_formation: string | null; donnees: DonneesSessionLive | null } | null
  const participants = s ? participantsEntreprise([{ titre: s.titre, date: s.date_formation, donnees: s.donnees }]) : []
  const emails = [...new Set(participants.map((p) => p.email?.toLowerCase()).filter((e): e is string => !!e))]

  const relances = await admin.from('formation_relances').select('id, objet, created_at').eq('espace_id', espace.id)
  const envois = ((relances.data ?? []) as EnvoiRelance[]).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const lignes =
    envois.length > 0
      ? await admin.from('formation_relance_destinataires').select(COLONNES_DESTINATAIRE).in('relance_id', envois.map((e) => e.id)).limit(5000)
      : { data: [] }
  const destinataires = ((lignes.data ?? []) as Ligne[]).map(versDestinataire)

  const [desinscrits, equipe] = await Promise.all([
    emails.length > 0 ? admin.from('formation_desinscriptions').select('email').in('email', emails) : Promise.resolve({ data: [] }),
    adressesEquipe(admin, emails),
  ])
  const decompte = calculerDestinataires(participants, {
    desinscrits: new Set(((desinscrits.data ?? []) as { email: string }[]).map((d) => d.email)),
    equipe,
    ontRepondu: new Set(destinataires.filter((d) => d.reponse !== null).map((d) => d.email.toLowerCase())),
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

export async function lireSuiviRelances(admin: Admin, espaces: Espace[], maintenant: number): Promise<Record<string, SuiviRelance>> {
  const suivis: Record<string, SuiviRelance> = {}
  for (const espace of espaces) {
    const c = await lireContexteEnvoi(admin, espace)
    const permis = peutEnvoyer(c.datesEnvois, maintenant)
    suivis[espace.id] = {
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
  }
  return suivis
}

/** Ce que voit le participant de sa propre réponse. */
export interface DestinataireParticipant {
  id: string
  email: string
  prenom: string | null
  reponse: ReponseRelance | null
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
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
  const ligne = await admin.from('formation_relance_destinataires').select(COLONNES_DESTINATAIRE).eq('jeton_empreinte', empreinte).maybeSingle()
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
    destinataire: {
      id: d.id, email: d.email, prenom: d.prenom, reponse: d.reponse, tache: d.tache, temps_avant_min: d.temps_avant_min,
      temps_apres_min: d.temps_apres_min, question_clinique: d.question_clinique, desinscrit: !!desinscription.data,
    },
  }
}

/** Efface les lignes de destinataires de plus de 12 mois ; renvoie leur nombre. */
export async function purgerReponsesAnciennes(admin: Admin, maintenant: number): Promise<number> {
  const limite = new Date(maintenant - DOUZE_MOIS_MS).toISOString()
  const { data } = await admin.from('formation_relance_destinataires').delete().lt('created_at', limite).select('id')
  return ((data ?? []) as Ligne[]).length
}
