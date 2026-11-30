// ============================================
// Attribution des sessions Studia Live — règles pures (sans E/S)
// ============================================
// Qui peut recevoir une session, quand, les alertes montrées à l'admin et les
// filtres de l'onglet. Les formes de données viennent du contrat de Studia Live.

export type StatutSessionLive = 'preparation' | 'en_cours' | 'cloturee'

export const STATUT_SESSION_LABELS: Record<StatutSessionLive, string> = {
  preparation: 'À venir',
  en_cours: 'En cours',
  cloturee: 'Clôturée',
}

/** Une session telle que la liste Studia Live la rend. */
export interface SessionAttribuable {
  id: string
  code: string
  titre: string
  formation_code: string | null
  formation_label: string | null
  date_formation: string | null
  statut: StatutSessionLive
  /** Animateur actuel dans Studia Live ; null si son compte n'existe plus. */
  formateur: { email: string | null; nom: string | null } | null
}

/** Un collaborateur actif au rôle « formateur ». */
export interface FormateurAttribuable {
  id: string
  nom: string
  email: string | null
}

/**
 * Pourquoi ce formateur ne peut pas recevoir de session, ou null s'il le peut.
 * WHY: son compte Studia Live est rattaché à son adresse e-mail.
 */
export function motifNonAttribuable(formateur: FormateurAttribuable): string | null {
  return formateur.email?.trim() ? null : 'Ajoutez une adresse e-mail à la fiche de ce formateur.'
}

/** L'animateur ne change que tant que la session n'a pas commencé. */
export function peutAttribuer(statut: StatutSessionLive): boolean {
  return statut === 'preparation'
}

export interface AttributionResume {
  live_session_id: string
  collaborator_id: string
  date_formation: string | null
}

/** Le formateur a-t-il déjà une autre session ce jour-là ? Alerte, pas un blocage. */
export function aUnDoublonDeDate(
  attributions: AttributionResume[],
  collaboratorId: string,
  date: string | null,
  sessionId: string,
): boolean {
  if (!date) return false
  return attributions.some(
    (a) => a.collaborator_id === collaboratorId && a.date_formation === date && a.live_session_id !== sessionId,
  )
}

/**
 * L'animateur connu de Studia Live diffère-t-il du formateur enregistré ici ?
 * Vrai quand il a été changé directement dans Studia Live : l'onglet le
 * signale, il ne corrige rien tout seul.
 */
export function ecartAnimateur(session: SessionAttribuable, enregistre: FormateurAttribuable | null): boolean {
  if (!enregistre) return false
  const actuel = session.formateur?.email?.trim().toLowerCase() ?? ''
  return actuel !== (enregistre.email?.trim().toLowerCase() ?? '')
}

export interface FiltreSessions {
  statut: StatutSessionLive | 'toutes'
  recherche: string
}

export function filtrerSessions(sessions: SessionAttribuable[], filtre: FiltreSessions): SessionAttribuable[] {
  const q = filtre.recherche.trim().toLowerCase()
  return sessions.filter((s) => {
    if (filtre.statut !== 'toutes' && s.statut !== filtre.statut) return false
    if (!q) return true
    return [s.titre, s.code, s.formateur?.nom ?? '', s.formateur?.email ?? ''].some((c) => c.toLowerCase().includes(q))
  })
}

/** Prénom transmis à Studia Live pour créer le compte : premier mot du nom. */
export function prenomDe(nomComplet: string): string {
  return (nomComplet.trim().split(/\s+/)[0] || 'Formateur').slice(0, 60)
}
