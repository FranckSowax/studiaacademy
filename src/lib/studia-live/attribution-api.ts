// ============================================
// Attribution des sessions — appels signés à Studia Live (serveur uniquement)
// ============================================
// Liste de toutes les sessions de la section Studia Academy, et changement de
// l'animateur d'une session. Mêmes règles que le pilotage : appels signés,
// jamais depuis le navigateur, jamais d'exception levée.

import { configLancement } from './lancement'
import { BASE, MESSAGES_ERREUR_LIVE, appelSigne, echec, type CodeErreurLive } from './pilotage'
import type { SessionAttribuable, StatutSessionLive } from './attribution-regles'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGE = 50
/** Garde-fou : 20 pages de 50 sessions. */
const MAX_PAGES = 20
const DELAI_MS = 20_000
const STATUTS: readonly StatutSessionLive[] = ['preparation', 'en_cours', 'cloturee']

export type CodeErreurAttribution = CodeErreurLive | 'liste_indisponible'

export type ResultatAttributionLive<T> =
  | { ok: true; data: T }
  | { ok: false; code: CodeErreurAttribution; message: string }

const MISE_A_JOUR = 'Studia Live doit être mis à jour pour gérer l’attribution des sessions.'

const objet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const texte = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function lireFormateur(v: unknown): { email: string | null; nom: string | null } | null {
  return objet(v) ? { email: texte(v.email), nom: texte(v.nom) } : null
}

function lireSession(v: unknown): SessionAttribuable | null {
  if (!objet(v) || typeof v.id !== 'string' || !UUID.test(v.id)) return null
  if (typeof v.code !== 'string' || typeof v.titre !== 'string') return null
  if (!STATUTS.includes(v.statut as StatutSessionLive)) return null
  return {
    id: v.id,
    code: v.code,
    titre: v.titre,
    formation_code: texte(v.formation_code),
    formation_label: texte(v.formation_label),
    date_formation: texte(v.date_formation),
    statut: v.statut as StatutSessionLive,
    formateur: lireFormateur(v.formateur),
  }
}

function lirePage(v: unknown): { total: number; sessions: SessionAttribuable[] } | null {
  if (!objet(v) || !Array.isArray(v.sessions) || typeof v.total !== 'number') return null
  const sessions = v.sessions.map(lireSession)
  // Une seule ligne hors contrat invalide la page : on n'affiche pas une liste tronquée en silence.
  if (sessions.some((s) => s === null)) return null
  return { total: v.total, sessions: sessions as SessionAttribuable[] }
}

/**
 * Toutes les sessions de la section Studia Academy, quel que soit leur état,
 * de la plus récente à la plus ancienne.
 *
 * @example
 * const r = await listerToutesSessionsLive()
 * if (r.ok) console.log(r.data.length)
 */
export async function listerToutesSessionsLive(): Promise<ResultatAttributionLive<SessionAttribuable[]>> {
  const config = configLancement()
  if (!config) return echec('non_configure')

  const sessions: SessionAttribuable[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await appelSigne(config, 'GET', `${BASE}/toutes?limite=${PAGE}&decalage=${sessions.length}`, '', DELAI_MS, lirePage)
    if (!r.ok) {
      // WHY: avant sa mise à jour, Studia Live prend « toutes » pour un
      // identifiant de session et répond 404 — ce n'est pas une panne.
      if (page === 0 && r.code === 'session_introuvable') return { ok: false, code: 'liste_indisponible', message: MISE_A_JOUR }
      return r
    }
    sessions.push(...r.data.sessions)
    if (r.data.sessions.length === 0 || sessions.length >= r.data.total) break
  }
  return { ok: true, data: sessions }
}

function lireAttribution(v: unknown): { email: string | null; nom: string | null } | null {
  return objet(v) && objet(v.session) ? lireFormateur(v.formateur) : null
}

/**
 * Confie une session en préparation au formateur de cette adresse. Rend le
 * formateur confirmé par Studia Live. Sans effet s'il l'anime déjà.
 *
 * WHY: l'adresse doit venir de la fiche collaborateur relue en base par
 * l'appelant — jamais du navigateur.
 *
 * @example
 * const r = await attribuerSessionLive(sessionId, { email: 'awa@exemple.test', prenom: 'Awa' })
 */
export async function attribuerSessionLive(
  sessionId: string,
  formateur: { email: string; prenom: string },
): Promise<ResultatAttributionLive<{ email: string | null; nom: string | null }>> {
  const config = configLancement()
  if (!config) return echec('non_configure')
  if (!UUID.test(sessionId)) return echec('session_introuvable')
  const corps = JSON.stringify({ email: formateur.email, prenom: formateur.prenom })
  return appelSigne(config, 'POST', `${BASE}/${sessionId}/formateur`, corps, DELAI_MS, lireAttribution)
}

/** Message d'un code d'erreur (pour un appelant qui n'a que le code). */
export function messageAttribution(code: CodeErreurAttribution): string {
  return code === 'liste_indisponible' ? MISE_A_JOUR : MESSAGES_ERREUR_LIVE[code]
}
