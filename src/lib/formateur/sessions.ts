// ============================================
// Espace formateur — lecture des sessions (serveur uniquement)
// ============================================
// Sessions à venir (attributions du chantier 2) et sessions animées (suivi
// rapatrié de Studia Live). Lecture avec le service_role : l'appelant passe la
// fiche du formateur, lue par `lireAccesFormateur`.

import { createAdminClient } from '@/lib/supabase/admin'
import { repartirMesSessions, type StatutSessionLive } from '@/lib/studia-live/attribution-regles'
import type { ActiviteLive, DonneesSessionLive, IndicateursLive } from '@/lib/studia-live/pilotage'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import type { FicheDuFormateur } from './acces'
import {
  echapperMotifIlike,
  estAnimeePar,
  participantsPublics,
  regrouperParticipants,
  versSessionAnimee,
  type ParticipantBrut,
  type ParticipantFormateur,
  type ParticipantPublic,
  type SessionAnimee,
} from './sessions-regles'

/** Plafond de sessions animées lues pour un formateur. */
const MAX_ANIMEES = 300

export interface SessionAVenir {
  id: string
  code: string
  titre: string
  formation: string | null
  date: string | null
  enCours: boolean
}

/** Date du jour à Libreville, au format AAAA-MM-JJ. */
export function aujourdhuiLibreville(maintenant: Date = new Date()): string {
  return maintenant.toLocaleDateString('en-CA', { timeZone: 'Africa/Libreville' })
}

/** Sessions attribuées au formateur, non clôturées et dont la date n'est pas passée. */
export async function lireSessionsAVenir(fiche: FicheDuFormateur, aujourdhui: string): Promise<SessionAVenir[]> {
  const { data } = await createAdminClient()
    .from('live_sessions_attributions')
    .select('live_session_id, code, titre, formation_label, date_formation, statut_live')
    .eq('collaborator_id', fiche.collaboratorId)
  const lignes = (data ?? []) as {
    live_session_id: string
    code: string
    titre: string
    formation_label: string | null
    date_formation: string | null
    statut_live: StatutSessionLive
  }[]
  return repartirMesSessions(lignes, aujourdhui).aVenir.map((l) => ({
    id: l.live_session_id,
    code: l.code,
    titre: l.titre,
    formation: l.formation_label,
    date: l.date_formation,
    enCours: l.statut_live === 'en_cours',
  }))
}

/** Ligne de la liste : ni détail ni réponses, seulement l'adresse de l'animateur. */
interface LigneSuiviFormateur {
  live_session_id: string
  code: string
  titre: string
  formation_label: string | null
  date_formation: string | null
  resume: Record<string, unknown> | null
  animateur: string | null
}

type ParticipantLive = NonNullable<DonneesSessionLive['participants']>[number]

interface LigneAvecParticipants extends LigneSuiviFormateur {
  participants: ParticipantLive[] | null
}

const COLONNES_LISTE = 'live_session_id, code, titre, formation_label, date_formation, resume, animateur:donnees->formateur->>email'
const COLONNES_PARTICIPANTS = `${COLONNES_LISTE}, participants:donnees->participants`
const COLONNES_DETAIL = 'live_session_id, code, titre, formation_label, date_formation, resume, supprimee_live_le, donnees'

/**
 * Lignes de suivi des sessions que ce formateur a animées. `indisponible`
 * est vrai si la table de suivi manque ou ne répond pas.
 *
 * WHY: le filtre porte sur l'animateur enregistré par Studia Live
 * (donnees.formateur.email), puis il est revérifié ici sans tenir compte de
 * la casse — la base peut contenir une adresse saisie avec des majuscules.
 * On ne lit pas tout le jsonb `donnees` (réponses de chaque participant,
 * jusqu'à 300 sessions) : seulement l'adresse, et les participants quand
 * la page en a besoin.
 */
async function lireLignes<T extends LigneSuiviFormateur>(
  fiche: FicheDuFormateur,
  colonnes: string,
): Promise<{ lignes: T[]; indisponible: boolean }> {
  if (!fiche.email) return { lignes: [], indisponible: false }
  const { data, error } = await createAdminClient()
    .from('live_sessions_suivi')
    // Le client ne type pas les alias de chemin JSON : cast local.
    .select(colonnes as '*')
    .ilike('donnees->formateur->>email', echapperMotifIlike(fiche.email))
    .is('supprimee_live_le', null)
    .order('date_formation', { ascending: false, nullsFirst: false })
    .limit(MAX_ANIMEES)
  if (error) {
    if (!TABLE_ABSENTE.has(error.code ?? '')) console.error(`[formateur] lecture du suivi impossible: ${error.code ?? ''}`)
    return { lignes: [], indisponible: true }
  }
  const lignes = ((data ?? []) as unknown as T[]).filter((l) => estAnimeePar(l.animateur, fiche.email))
  return { lignes, indisponible: false }
}

const versBruts = (participants: ParticipantLive[] | null | undefined): ParticipantBrut[] =>
  (participants ?? []).map((p) => ({
    prenom: p.prenom,
    email: p.email,
    reussite: p.reussite_pct,
    participation: p.participation_pct,
    rang: p.rang,
  }))

/**
 * Sessions clôturées animées par le formateur, de la plus récente à la plus ancienne.
 *
 * @example
 * const { sessions, indisponible } = await lireSessionsAnimees(acces.fiche)
 */
export async function lireSessionsAnimees(fiche: FicheDuFormateur): Promise<{ sessions: SessionAnimee[]; indisponible: boolean }> {
  const { lignes, indisponible } = await lireLignes<LigneSuiviFormateur>(fiche, COLONNES_LISTE)
  return { sessions: lignes.map(versSessionAnimee), indisponible }
}

/** Personnes formées au fil de ses sessions. Aucune adresse e-mail dans le résultat. */
export async function lireParticipants(fiche: FicheDuFormateur): Promise<{ participants: ParticipantFormateur[]; indisponible: boolean }> {
  const { lignes, indisponible } = await lireLignes<LigneAvecParticipants>(fiche, COLONNES_PARTICIPANTS)
  return {
    participants: regrouperParticipants(
      lignes.map((l) => ({ titre: l.titre, date: l.date_formation, participants: versBruts(l.participants) })),
    ),
    indisponible,
  }
}

export interface ResultatsSession {
  session: SessionAnimee
  indicateurs: IndicateursLive | null
  activites: Pick<ActiviteLive, 'id' | 'ordre' | 'type' | 'titre' | 'taux_bonne_reponse' | 'nb_reponses'>[]
  participants: ParticipantPublic[]
}

/**
 * Résultats d'une session clôturée, ou null si ce formateur ne l'a pas animée
 * (l'appelant répond alors 404, même si l'identifiant existe).
 * Ni adresses ni réponses individuelles des participants dans le résultat.
 */
export async function lireResultatsSession(fiche: FicheDuFormateur, sessionId: string): Promise<ResultatsSession | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) return null
  const { data } = await createAdminClient().from('live_sessions_suivi').select(COLONNES_DETAIL).eq('live_session_id', sessionId).maybeSingle()
  const ligne = data as unknown as
    | (Omit<LigneSuiviFormateur, 'animateur'> & { supprimee_live_le: string | null; donnees: DonneesSessionLive | null })
    | null
  // Une session supprimée dans Studia Live n'est plus visible, comme dans les listes.
  if (!ligne || ligne.supprimee_live_le || !estAnimeePar(ligne.donnees?.formateur?.email, fiche.email)) return null
  return {
    session: versSessionAnimee(ligne),
    indicateurs: ligne.donnees?.indicateurs ?? null,
    activites: (ligne.donnees?.activites ?? []).map((a) => ({
      id: a.id,
      ordre: a.ordre,
      type: a.type,
      titre: a.titre,
      taux_bonne_reponse: a.taux_bonne_reponse,
      nb_reponses: a.nb_reponses,
    })),
    participants: participantsPublics(versBruts(ligne.donnees?.participants)),
  }
}
