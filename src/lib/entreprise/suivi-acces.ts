import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import type { createAdminClient } from '@/lib/supabase/admin'
import { lireCatalogue } from '@/lib/diagnostic-ia/catalogue'
import type { Espace } from './ressources-regles'
import { lireEspacesDuCompte } from './ressources-acces'
import {
  echeanceCourante, estEcheance, estFrequence, estUsage, etatEcheances, pointDe, rappelAtelier, resumerSuivi, type PointSuivi, type RappelAtelier, type ResumeSuivi, type TacheSuivie,
} from './suivi-regles'

/**
 * Lectures du suivi des progrès. Serveur uniquement, avec la clé de service.
 * Un participant ne lit que ses propres tâches ; la liste nominative ne sort
 * que vers l'admin d'Academy, jamais vers la direction de l'entreprise.
 */

type Admin = ReturnType<typeof createAdminClient>
type Ligne = Record<string, unknown>

export const MIGRATION_SUIVI = 'Appliquez la migration 20270104120000_formation_suivi.sql pour activer le suivi des progrès.'
const DOUZE_MOIS_MS = 365 * 86_400_000
/** Table inconnue de Postgres ou de PostgREST : la migration n'est pas appliquée. */
const TABLE_ABSENTE = new Set(['42P01', 'PGRST205'])

export type LectureTaches = { ok: true; taches: TacheSuivie[] } | { ok: false; code: string | undefined }

/** Tâches et points d'un espace, pour tous les participants ou pour un seul compte. */
export async function lireTaches(admin: Admin, espaceId: string, userId?: string): Promise<LectureTaches> {
  let requete = admin
    .from('formation_suivi_taches')
    .select('id, user_id, rang, intitule, frequence, minutes_avant')
    .eq('espace_id', espaceId)
  if (userId) requete = requete.eq('user_id', userId)
  const lues = await requete.limit(3000)
  if (lues.error) return { ok: false, code: lues.error.code }
  const lignes = (lues.data ?? []) as Ligne[]
  if (lignes.length === 0) return { ok: true, taches: [] }
  const points = await admin
    .from('formation_suivi_points')
    .select('tache_id, echeance_jours, minutes, usage_ia, blocage')
    .in('tache_id', lignes.map((l) => String(l.id)))
    .limit(6000)
  if (points.error) return { ok: false, code: points.error.code }

  const parTache = new Map<string, PointSuivi[]>()
  for (const p of (points.data ?? []) as Ligne[]) {
    if (!estEcheance(p.echeance_jours) || !estUsage(p.usage_ia)) continue
    const liste = parTache.get(String(p.tache_id)) ?? []
    liste.push({
      echeance_jours: p.echeance_jours,
      minutes: Number(p.minutes),
      usage_ia: p.usage_ia,
      blocage: typeof p.blocage === 'string' ? p.blocage : null,
    })
    parTache.set(String(p.tache_id), liste)
  }
  const taches = lignes.flatMap((l): TacheSuivie[] =>
    estFrequence(l.frequence)
      ? [{
          id: String(l.id), user_id: String(l.user_id), rang: Number(l.rang), intitule: String(l.intitule ?? ''),
          frequence: l.frequence, minutes_avant: Number(l.minutes_avant), points: parTache.get(String(l.id)) ?? [],
        }]
      : [],
  )
  return { ok: true, taches: taches.sort((a, b) => a.rang - b.rang) }
}

export interface FormationSuivie {
  titre: string
  date: string | null
  score: number
  rang: number | null
  nb_participants: number | null
  lien_finale: string | null
}

export interface ContexteSuivi {
  formation: FormationSuivie
  rappel: RappelAtelier
  /** Tâches relevées par le diagnostic de l'entreprise, proposées à la saisie. */
  suggestions: string[]
}

/** La formation suivie par ce compte dans cet espace et de quoi l’aider à choisir ses tâches ; null s’il n’y a pas participé. */
export async function lireContexteSuivi(
  admin: Admin,
  espaceId: string,
  compte: { id: string; email: string | null },
): Promise<ContexteSuivi | null> {
  const espace = await admin.from('formation_espaces').select('company_session_id').eq('id', espaceId).maybeSingle()
  const lienId = (espace.data as { company_session_id: string } | null)?.company_session_id
  if (!lienId) return null
  const lien = await admin.from('company_sessions').select('company_id, live_session_id').eq('id', lienId).maybeSingle()
  const l = lien.data as { company_id: string; live_session_id: string | null } | null
  if (!l?.live_session_id) return null
  const session = await admin
    .from('live_sessions_suivi')
    .select('code, titre, date_formation, donnees')
    .eq('live_session_id', l.live_session_id)
    .maybeSingle()
  const s = session.data as { code: string; titre: string; date_formation: string | null; donnees: DonneesSessionLive | null } | null
  if (!s) return null
  const [participations, diagnostics] = await Promise.all([
    admin
      .from('live_participations')
      .select('session_titre, date_formation, score, rang, nb_participants, lien_finale')
      .eq('user_id', compte.id)
      .eq('session_code', s.code)
      .order('score', { ascending: false })
      .limit(1),
    admin.from('company_diagnostics').select('config, created_at').eq('company_id', l.company_id).order('created_at', { ascending: false }).limit(5),
  ])
  const p = ((participations.data ?? []) as Ligne[])[0]
  if (!p) return null
  const catalogue = ((diagnostics.data ?? []) as Ligne[]).map((d) => lireCatalogue(d.config)).find((c) => c !== null)
  const nombre = (v: unknown) => (typeof v === 'number' ? v : null)
  return {
    formation: {
      titre: s.titre,
      date: s.date_formation ?? (typeof p.date_formation === 'string' ? p.date_formation : null),
      score: nombre(p.score) ?? 0,
      rang: nombre(p.rang),
      nb_participants: nombre(p.nb_participants),
      lien_finale: typeof p.lien_finale === 'string' ? p.lien_finale : null,
    },
    rappel: rappelAtelier(s.donnees, compte),
    suggestions: catalogue ? catalogue.taches.map((t) => t.label) : [],
  }
}

/** Espaces publiés des formations suivies par ce compte, avec leur titre. */
export async function lireFormationsSuivies(admin: Admin, userId: string): Promise<{ espaceId: string; titre: string }[]> {
  const ids = Object.values(await lireEspacesDuCompte(admin, userId))
  if (ids.length === 0) return []
  const { data } = await admin.from('formation_espaces').select('id, titre').in('id', ids).order('created_at', { ascending: false })
  return ((data ?? []) as { id: string; titre: string }[]).map((e) => ({ espaceId: e.id, titre: e.titre }))
}

/** Ce que montre la carte du tableau de bord. */
export interface ApercuSuivi {
  espaceId: string
  titre: string
  taches: number
  /** Tâches dont le point de l'échéance en cours est rempli. */
  faits: number
  /** « à 1 mois », « à 3 mois », ou null si aucun point n'est ouvert. */
  echeance: string | null
}

export async function lireApercusSuivi(
  admin: Admin,
  compte: { id: string; email: string | null },
  maintenant: number,
): Promise<ApercuSuivi[]> {
  const formations = (await lireFormationsSuivies(admin, compte.id)).slice(0, 3)
  return Promise.all(
    formations.map(async (f) => {
      const [contexte, lu] = await Promise.all([lireContexteSuivi(admin, f.espaceId, compte), lireTaches(admin, f.espaceId, compte.id)])
      const echeance = echeanceCourante(etatEcheances(contexte?.formation.date ?? null, maintenant))
      const taches = lu.ok ? lu.taches : []
      return {
        ...f,
        taches: taches.length,
        faits: echeance ? taches.filter((t) => pointDe(t, echeance.jours)).length : 0,
        echeance: echeance?.libelle ?? null,
      }
    }),
  )
}

/**
 * Comptes à jour de leur suivi, à ne pas relancer : le point de l'échéance en
 * cours est rempli pour toutes leurs tâches ou, avant la première échéance,
 * leurs tâches sont choisies.
 */
export async function lireComptesAJour(
  admin: Admin,
  espaceId: string,
  dateFormation: string | null,
  maintenant: number,
): Promise<{ ok: true; comptes: string[] } | { ok: false; code: string | undefined }> {
  const lu = await lireTaches(admin, espaceId)
  if (!lu.ok) return lu.code && TABLE_ABSENTE.has(lu.code) ? { ok: true, comptes: [] } : lu
  const echeance = echeanceCourante(etatEcheances(dateFormation, maintenant))
  const parCompte = new Map<string, boolean>()
  for (const t of lu.taches) parCompte.set(t.user_id, (parCompte.get(t.user_id) ?? true) && (!echeance || !!pointDe(t, echeance.jours)))
  return { ok: true, comptes: [...parCompte].filter(([, aJour]) => aJour).map(([id]) => id) }
}

export interface PersonneSuivie {
  user_id: string
  nom: string
  taches: TacheSuivie[]
}

export interface SuiviAdmin {
  resume: ResumeSuivi
  personnes: PersonneSuivie[]
  erreur: string | null
}

async function lireSuiviAdmin(admin: Admin, espaceId: string): Promise<SuiviAdmin> {
  const vide = { resume: resumerSuivi([]), personnes: [] }
  const lu = await lireTaches(admin, espaceId)
  if (!lu.ok) {
    console.error(`[suivi] lecture impossible (${lu.code})`)
    return { ...vide, erreur: lu.code && TABLE_ABSENTE.has(lu.code) ? MIGRATION_SUIVI : 'Lecture du suivi impossible. Réessayez dans un instant.' }
  }
  const ids = [...new Set(lu.taches.map((t) => t.user_id))]
  if (ids.length === 0) return { ...vide, erreur: null }
  const profils = await admin.from('profiles').select('id, full_name, email').in('id', ids)
  const noms = new Map(
    ((profils.data ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((p) => [p.id, p.full_name?.trim() || p.email || '']),
  )
  return {
    resume: resumerSuivi(lu.taches),
    personnes: ids
      .map((id) => ({ user_id: id, nom: noms.get(id) || 'Participant', taches: lu.taches.filter((t) => t.user_id === id) }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    erreur: null,
  }
}

/** Suivi des progrès de chaque espace, pour le dossier de l'entreprise. */
export async function lireSuivisAdmin(admin: Admin, espaces: Espace[]): Promise<Record<string, SuiviAdmin>> {
  const suivis = await Promise.all(espaces.map((e) => lireSuiviAdmin(admin, e.id)))
  return Object.fromEntries(espaces.map((e, i) => [e.id, suivis[i]]))
}

/** Efface les tâches suivies depuis plus de 12 mois (leurs points suivent) ; renvoie leur nombre. */
export async function purgerSuivisAnciens(admin: Admin, maintenant: number): Promise<number> {
  const limite = new Date(maintenant - DOUZE_MOIS_MS).toISOString()
  const { data, error } = await admin.from('formation_suivi_taches').delete().lt('created_at', limite).select('id')
  if (error) throw new Error(`[suivi] purge impossible (${error.code})`)
  return ((data ?? []) as Ligne[]).length
}
