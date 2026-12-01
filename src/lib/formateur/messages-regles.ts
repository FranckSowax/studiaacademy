// ============================================
// Messagerie formateur ↔ administration — règles pures (sans E/S)
// ============================================
// Un seul fil par formateur. Texte seul ; l'affichage se fait en JSX, jamais en HTML.

import { jourLong } from '@/lib/studia-live/suivi-regles'

export const CORPS_MAX = 2000
const FUSEAU = 'Africa/Libreville'

export type AuteurMessage = 'formateur' | 'admin'

/** Refus d'écrire à une fiche sans compte, et explication sous le champ désactivé. */
export const SANS_COMPTE = 'Ce formateur n’a pas encore de compte : il ne pourrait pas lire votre message.'

/**
 * Refus d'écrire à une fiche désactivée, et explication sous le champ désactivé.
 * WHY: une fiche inactive n'ouvre plus l'espace formateur (`lireAccesFormateur`).
 */
export const FICHE_INACTIVE = 'Ce formateur est désactivé : il ne pourrait pas lire votre message.'

export interface MessageFil {
  id: string
  auteur: AuteurMessage
  corps: string
  /** Lu par l'autre partie ; null tant qu'il ne l'a pas été. */
  luLe: string | null
  createdAt: string
}

/**
 * Corps d'un message : 1 à 2 000 caractères après suppression des espaces en bord.
 *
 * @example
 * validerCorps('  Bonjour ') // { ok: true, corps: 'Bonjour' }
 */
export function validerCorps(valeur: unknown): { ok: true; corps: string } | { ok: false; error: string } {
  const corps = typeof valeur === 'string' ? valeur.trim() : ''
  if (!corps) return { ok: false, error: 'Écrivez votre message.' }
  if (corps.length > CORPS_MAX) return { ok: false, error: 'Votre message dépasse 2 000 caractères.' }
  return { ok: true, corps }
}

/**
 * Messages de l'autre partie que ce lecteur n'a pas encore lus.
 *
 * @example
 * compterNonLus(fil, 'admin') // messages du formateur non lus
 */
export function compterNonLus(messages: Pick<MessageFil, 'auteur' | 'luLe'>[], lecteur: AuteurMessage): number {
  return messages.filter((m) => m.auteur !== lecteur && m.luLe === null).length
}

/**
 * L'équipe reçoit un WhatsApp au premier message non lu d'un fil seulement.
 * WHY: un formateur qui écrit dix messages d'affilée ne doit pas déclencher
 * dix WhatsApp ; le suivant part quand l'admin a lu le fil.
 *
 * @example
 * doitPrevenirEquipe(0) // true
 */
export function doitPrevenirEquipe(nonLusAvant: number): boolean {
  return nonLusAvant === 0
}

export interface MessageAffiche {
  id: string
  /** Écrit par le lecteur de la page. */
  deMoi: boolean
  auteur: string
  corps: string
  /** « 14:05 », heure de Libreville. */
  heure: string
}

export interface JourDeFil {
  jour: string
  libelle: string
  messages: MessageAffiche[]
}

const jourDe = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: FUSEAU })
const heureDe = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' })

function veilleDe(jour: string): string {
  const d = new Date(`${jour}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Le fil prêt à afficher : du plus ancien au plus récent, regroupé par jour
 * de Libreville. Mis en forme côté serveur pour que l'heure ne change pas à
 * l'hydratation selon le fuseau du navigateur.
 *
 * @example
 * regrouperParJour(fil, 'formateur', { formateur: 'Vous', admin: 'Studia Academy' }, aujourdhuiLibreville())
 */
export function regrouperParJour(
  messages: MessageFil[],
  lecteur: AuteurMessage,
  libelles: Record<AuteurMessage, string>,
  aujourdhui: string,
): JourDeFil[] {
  const jours: JourDeFil[] = []
  const chronologique = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const m of chronologique) {
    const jour = jourDe(m.createdAt)
    let groupe = jours.at(-1)
    if (groupe?.jour !== jour) {
      const libelle = jour === aujourdhui ? 'Aujourd’hui' : jour === veilleDe(aujourdhui) ? 'Hier' : jourLong(jour)
      groupe = { jour, libelle, messages: [] }
      jours.push(groupe)
    }
    groupe.messages.push({ id: m.id, deMoi: m.auteur === lecteur, auteur: libelles[m.auteur], corps: m.corps, heure: heureDe(m.createdAt) })
  }
  return jours
}
