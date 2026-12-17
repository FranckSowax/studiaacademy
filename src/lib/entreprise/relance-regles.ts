import type { ParticipantEntreprise } from './dossier-regles'

/**
 * Règles pures des relances après formation : qui reçoit l'e-mail, quand
 * un envoi est permis, lecture des saisies, résumé des réponses.
 */

export const REPONSES = ['fait', 'pas_encore', 'aide'] as const
export type ReponseRelance = (typeof REPONSES)[number]
export const LIBELLE_REPONSE: Record<ReponseRelance, string> = {
  fait: 'C’est fait',
  pas_encore: 'Pas encore',
  aide: 'J’ai besoin d’aide',
}

export const ENVOIS_MAX = 2
export const DELAI_ENTRE_ENVOIS_JOURS = 7
export const DESTINATAIRES_MAX = 100
export const LIEN_VALIDE_JOURS = 60
const JOUR = 86_400_000

type Echec = { ok: false; error: string }
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const champs = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export const estReponse = (v: unknown): v is ReponseRelance => REPONSES.includes(v as ReponseRelance)

export interface DestinataireCalcule {
  cle: string
  prenom: string | null
  email: string
}

export interface Decompte {
  destinataires: DestinataireCalcule[]
  sans_email: number
  desinscrits: number
  equipe: number
  deja_repondu: number
}

/**
 * Destinataires d'une relance parmi les participants (déjà dédoublonnés) :
 * une adresse valide, non désinscrite, hors équipe (adresse ou compte
 * Academy, sans tenir compte de la casse), et qui n'a
 * pas déjà répondu à une relance de cette formation.
 */
export function calculerDestinataires(
  participants: ParticipantEntreprise[],
  exclus: { desinscrits: Set<string>; equipe: Set<string>; ontRepondu: Set<string>; comptesEquipe?: Set<string> },
): Decompte {
  const r: Decompte = { destinataires: [], sans_email: 0, desinscrits: 0, equipe: 0, deja_repondu: 0 }
  const vus = new Set<string>()
  for (const p of participants) {
    const email = p.email?.trim().toLowerCase()
    if (!email) r.sans_email++
    else if (vus.has(email)) continue
    else if (exclus.desinscrits.has(email)) r.desinscrits++
    else if (exclus.equipe.has(email) || (p.academy_user_id && exclus.comptesEquipe?.has(p.academy_user_id))) r.equipe++
    else if (exclus.ontRepondu.has(email)) r.deja_repondu++
    else r.destinataires.push({ cle: p.cle, prenom: p.prenom, email })
    if (email) vus.add(email)
  }
  return r
}

/** Deux envois au plus par formation, espacés d'au moins 7 jours. */
export function peutEnvoyer(datesEnvois: string[], maintenant: number): { ok: true } | Echec {
  if (datesEnvois.length >= ENVOIS_MAX) return { ok: false, error: 'Deux relances au plus par formation.' }
  const dernier = Math.max(0, ...datesEnvois.map((d) => Date.parse(d)).filter((t) => !Number.isNaN(t)))
  if (dernier > 0 && maintenant - dernier < DELAI_ENTRE_ENVOIS_JOURS * JOUR) {
    return { ok: false, error: `Attendez ${DELAI_ENTRE_ENVOIS_JOURS} jours entre deux relances.` }
  }
  return { ok: true }
}

export function lireRelanceInput(saisie: unknown): { ok: true; valeurs: { objet: string; message: string } } | Echec {
  const s = champs(saisie)
  const objet = texte(s.objet, 150)
  // Un objet sur plusieurs lignes permettrait d'injecter des en-têtes d'e-mail.
  if (objet.length < 5 || /[\r\n]/.test(objet)) return { ok: false, error: 'Donnez un objet d’une ligne, de 5 caractères au moins.' }
  const message = texte(s.message, 2000)
  if (message.length < 20) return { ok: false, error: 'Écrivez un message d’au moins 20 caractères.' }
  return { ok: true, valeurs: { objet, message } }
}

export interface ReponseValeurs {
  reponse: ReponseRelance
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
}

/** Minutes entières entre 1 et 6 000 (100 heures), sinon null. */
function minutes(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 6000 ? n : null
}

export function lireReponseInput(saisie: unknown): { ok: true; valeurs: ReponseValeurs } | Echec {
  const s = champs(saisie)
  if (!estReponse(s.reponse)) return { ok: false, error: 'Choisissez une réponse.' }
  const fait = s.reponse === 'fait'
  return {
    ok: true,
    valeurs: {
      reponse: s.reponse,
      tache: texte(s.tache, 300) || null,
      temps_avant_min: fait ? minutes(s.temps_avant_min) : null,
      temps_apres_min: fait ? minutes(s.temps_apres_min) : null,
      question_clinique: texte(s.question_clinique, 500) || null,
    },
  }
}

/** Le lien personnel vaut 60 jours après l'envoi. */
export function lienValide(envoyeLe: string, maintenant: number): boolean {
  const t = Date.parse(envoyeLe)
  return !Number.isNaN(t) && maintenant - t <= LIEN_VALIDE_JOURS * JOUR
}

export function mediane(valeurs: number[]): number | null {
  if (valeurs.length === 0) return null
  const tri = [...valeurs].sort((a, b) => a - b)
  const milieu = Math.floor(tri.length / 2)
  return tri.length % 2 === 1 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2
}

export interface LigneReponse {
  email: string
  envoye: boolean
  repondu_le: string | null
  reponse: ReponseRelance | null
  temps_avant_min: number | null
  temps_apres_min: number | null
}

export interface ResumeReponses {
  envoyes: number
  repondus: number
  fait: number
  pas_encore: number
  aide: number
  mediane_avant: number | null
  mediane_apres: number | null
}

/**
 * Une ligne par personne (adresse, sans casse) : celle qui porte une réponse,
 * la plus récente s'il y en a plusieurs. Une personne est « envoyée » si au
 * moins une de ses lignes l'est. WHY: une personne relancée deux fois ne doit
 * pas compter deux fois.
 */
function parPersonne(lignes: LigneReponse[]): LigneReponse[] {
  const personnes = new Map<string, LigneReponse>()
  for (const l of lignes) {
    const cle = l.email.trim().toLowerCase()
    const avant = personnes.get(cle)
    if (!avant) {
      personnes.set(cle, l)
      continue
    }
    const envoye = avant.envoye || l.envoye
    const plusRecente = l.reponse !== null && (avant.reponse === null || (l.repondu_le ?? '') > (avant.repondu_le ?? ''))
    personnes.set(cle, { ...(plusRecente ? l : avant), envoye })
  }
  return [...personnes.values()]
}

export function resumerReponses(toutesLignes: LigneReponse[]): ResumeReponses {
  const lignes = parPersonne(toutesLignes)
  const nombres = (cle: 'temps_avant_min' | 'temps_apres_min') => lignes.map((l) => l[cle]).filter((n): n is number => typeof n === 'number')
  const compte = (r: ReponseRelance) => lignes.filter((l) => l.reponse === r).length
  return {
    envoyes: lignes.filter((l) => l.envoye).length,
    repondus: lignes.filter((l) => l.reponse !== null).length,
    fait: compte('fait'),
    pas_encore: compte('pas_encore'),
    aide: compte('aide'),
    mediane_avant: mediane(nombres('temps_avant_min')),
    mediane_apres: mediane(nombres('temps_apres_min')),
  }
}
