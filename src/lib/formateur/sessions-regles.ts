// ============================================
// Espace formateur — sessions, indicateurs, participants (règles pures)
// ============================================
// Appartenance d'une session clôturée, lecture du résumé reçu de Studia Live,
// indicateurs de la vue d'ensemble, regroupement des participants.

const nombre = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const adresse = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '')

/**
 * Une session clôturée appartient à celui qui l'a animée, d'après Studia Live.
 *
 * @example
 * estAnimeePar('Awa@Exemple.test', 'awa@exemple.test') // true
 */
export function estAnimeePar(emailAnimateur: unknown, emailFormateur: string | null): boolean {
  const a = adresse(emailAnimateur)
  return a !== '' && a === adresse(emailFormateur)
}

/**
 * Échappe `%`, `_` et `\` d'une valeur destinée à un `ilike`, pour que la
 * comparaison soit une égalité insensible à la casse.
 *
 * @example
 * echapperMotifIlike('a_b@x.test') // 'a\\_b@x.test'
 */
export function echapperMotifIlike(valeur: string): string {
  return valeur.replace(/[%_\\]/g, '\\$&')
}

export interface SessionAnimee {
  id: string
  code: string
  titre: string
  formation: string | null
  date: string | null
  participants: number | null
  /** Pourcentages (0–100). */
  reussite: number | null
  participation: number | null
  /** Note sur 5. */
  satisfaction: number | null
  indice: number | null
}

/** Une ligne de `live_sessions_suivi`, ramenée à ce que l'espace affiche. */
export function versSessionAnimee(ligne: {
  live_session_id: string
  code: string
  titre: string
  formation_label: string | null
  date_formation: string | null
  resume: Record<string, unknown> | null
}): SessionAnimee {
  const r = ligne.resume ?? {}
  return {
    id: ligne.live_session_id,
    code: ligne.code,
    titre: ligne.titre,
    formation: ligne.formation_label,
    date: ligne.date_formation,
    participants: nombre(r.nb_participants),
    reussite: nombre(r.reussite_moy),
    participation: nombre(r.participation_moy),
    satisfaction: nombre(r.satisfaction),
    indice: nombre(r.indice),
  }
}

/**
 * Moyenne pondérée, arrondie à une décimale ; null sans aucune valeur.
 * WHY: une session de 30 personnes pèse plus qu'une de 5. Si aucun poids
 * n'est connu, chaque valeur compte pour un.
 */
export function moyennePonderee(valeurs: { valeur: number | null; poids: number | null }[]): number | null {
  const utiles = valeurs.filter((v): v is { valeur: number; poids: number | null } => v.valeur !== null)
  if (utiles.length === 0) return null
  const avecPoids = utiles.some((v) => (v.poids ?? 0) > 0)
  let somme = 0
  let total = 0
  for (const v of utiles) {
    const poids = avecPoids ? Math.max(v.poids ?? 0, 0) : 1
    somme += v.valeur * poids
    total += poids
  }
  return total === 0 ? null : Math.round((somme / total) * 10) / 10
}

export interface IndicateursFormateur {
  aVenir: number
  animees: number
  participants: number
  reussite: number | null
  participation: number | null
  satisfaction: number | null
}

export function calculerIndicateurs(aVenir: number, animees: SessionAnimee[]): IndicateursFormateur {
  const moyenne = (lire: (s: SessionAnimee) => number | null) =>
    moyennePonderee(animees.map((s) => ({ valeur: lire(s), poids: s.participants })))
  return {
    aVenir,
    animees: animees.length,
    participants: animees.reduce((n, s) => n + (s.participants ?? 0), 0),
    reussite: moyenne((s) => s.reussite),
    participation: moyenne((s) => s.participation),
    satisfaction: moyenne((s) => s.satisfaction),
  }
}

/** Un participant tel que le serveur le lit dans le détail d'une session. */
export interface ParticipantBrut {
  prenom: string | null
  email: string | null
  reussite: number | null
  participation: number | null
  rang: number | null
}

/** Ce que le navigateur du formateur reçoit : jamais d'adresse e-mail. */
export interface ParticipantPublic {
  prenom: string
  reussite: number | null
  participation: number | null
  rang: number | null
}

/** Participants d'une session, sans adresse, du premier au dernier rang. */
export function participantsPublics(participants: ParticipantBrut[]): ParticipantPublic[] {
  return participants
    .map((p) => ({ prenom: p.prenom?.trim() || 'Participant', reussite: p.reussite, participation: p.participation, rang: p.rang }))
    .sort((a, b) => (a.rang ?? Number.MAX_SAFE_INTEGER) - (b.rang ?? Number.MAX_SAFE_INTEGER))
}

export interface ParticipantFormateur {
  /** Clé d'affichage, sans donnée personnelle. */
  cle: string
  prenom: string
  sessions: number
  reussite: number | null
  derniere: { titre: string; date: string | null }
}

/**
 * Personnes formées au fil des sessions.
 * WHY: l'adresse e-mail sert seulement ici, côté serveur, à reconnaître une
 * même personne d'une session à l'autre ; elle n'est pas dans le résultat.
 * Sans adresse, chaque participation compte pour une personne.
 */
export function regrouperParticipants(
  sessions: { titre: string; date: string | null; participants: ParticipantBrut[] }[],
): ParticipantFormateur[] {
  const groupes = new Map<string, { prenom: string; reussites: number[]; sessions: number; derniere: { titre: string; date: string | null } }>()
  let anonymes = 0
  const chronologique = [...sessions].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  for (const s of chronologique) {
    for (const p of s.participants) {
      const email = adresse(p.email)
      const cle = email || `sans-adresse-${anonymes++}`
      const groupe = groupes.get(cle) ?? { prenom: '', reussites: [], sessions: 0, derniere: { titre: s.titre, date: s.date } }
      // Les sessions sont lues dans l'ordre : le dernier prénom et la dernière session l'emportent.
      groupe.prenom = p.prenom?.trim() || groupe.prenom || 'Participant'
      groupe.sessions += 1
      groupe.derniere = { titre: s.titre, date: s.date }
      if (p.reussite !== null) groupe.reussites.push(p.reussite)
      groupes.set(cle, groupe)
    }
  }
  return [...groupes.values()]
    .map((g, i) => ({
      cle: `p${i}`,
      prenom: g.prenom,
      sessions: g.sessions,
      reussite: g.reussites.length ? Math.round((g.reussites.reduce((a, b) => a + b, 0) / g.reussites.length) * 10) / 10 : null,
      derniere: g.derniere,
    }))
    .sort((a, b) => (b.derniere.date ?? '').localeCompare(a.derniere.date ?? ''))
}
