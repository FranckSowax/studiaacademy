// ============================================
// Agent messagerie du Terminal — règles (pur)
// ============================================
// Un agent Claude tourne sur le Mac de l'équipe (agents/messagerie-terminal)
// et répond à ce que Jade laisse à l'équipe. Ici : quelles conversations il
// peut prendre, et quand il doit s'abstenir. Le serveur revérifie à l'envoi.

import { createHash } from 'node:crypto'
import { JADE_IDENTITY, JADE_RESUME_MS, type ThreadLine } from '@/lib/jade/rules'
import { AGENT_TERMINAL } from './identite'

/** Jade répond en moins d'une minute : on lui laisse la priorité. */
export const ATTENTE_JADE_MS = 3 * 60_000
/** Un humain vient d'écrire : il est encore dans la conversation. */
export const HUMAIN_RECENT_MS = 30 * 60_000
/**
 * Conversation attribuée à une personne qui a écrit récemment : c'est la sienne,
 * sauf si le client attend depuis ATTENTE_REPRISE_MS.
 */
export const HUMAIN_ATTRIBUE_MS = 24 * 3_600_000
/** Jade reprend à 30 minutes ; ce qu'elle laisse alors revient à l'agent, pour que rien ne reste sans suite. */
export const ATTENTE_REPRISE_MS = JADE_RESUME_MS + 15 * 60_000
/** Au-delà, on ne réécrit pas à un client resté silencieux. */
export const CLIENT_SILENCIEUX_MS = 7 * 24 * 3_600_000

/** Accusés écrits par le site (site-request.ts) : pas un humain. */
const AUTOMATES = new Set<string | null>([JADE_IDENTITY.id, AGENT_TERMINAL.id, 'site'])

export type RaisonAttente =
  | 'rien_a_repondre'
  | 'jade_d_abord'
  | 'humain_actif'
  | 'deja_transmis'
  | 'stop'
  | 'trop_ancien'

export interface Situation {
  statut: string
  attribueeA: string | null
  /** Derniers messages, dans n'importe quel ordre. */
  lignes: readonly ThreadLine[]
  /** Dernière transmission à l'équipe par cet agent (ISO), ou null. */
  transmisLe: string | null
  stop: boolean
  maintenant: Date
}

const ms = (iso: string) => new Date(iso).getTime()

/** Dernier message du client, ou null. */
export function dernierDuClient<L extends ThreadLine>(lignes: readonly L[]): L | null {
  return lignes.filter((l) => !l.fromMe).reduce<L | null>((a, b) => (a && ms(a.sentAt) >= ms(b.sentAt) ? a : b), null)
}

/**
 * Raison de ne pas répondre, ou null si l'agent peut prendre la conversation.
 *
 * @example
 * raisonAttente({ statut: 'replied', … }) // 'rien_a_repondre'
 */
export function raisonAttente(s: Situation): RaisonAttente | null {
  if (s.stop) return 'stop'
  const client = dernierDuClient(s.lignes)
  // « open » = attend une réponse ; c'est aussi l'état que Jade remet après un passage de main.
  if (s.statut !== 'open' || !client) return 'rien_a_repondre'
  const t = s.maintenant.getTime()
  const recu = ms(client.sentAt)
  if (t - recu > CLIENT_SILENCIEUX_MS) return 'trop_ancien'
  if (t - recu < ATTENTE_JADE_MS) return 'jade_d_abord'
  const humain = Math.max(0, ...s.lignes.filter((l) => l.fromMe && !AUTOMATES.has(l.sentBy)).map((l) => ms(l.sentAt)))
  if (humain > recu) return 'rien_a_repondre'
  if (t - humain < HUMAIN_RECENT_MS || (s.attribueeA && t - humain < HUMAIN_ATTRIBUE_MS && t - recu < ATTENTE_REPRISE_MS)) return 'humain_actif'
  if (s.transmisLe && ms(s.transmisLe) >= recu) return 'deja_transmis'
  return null
}

/**
 * Identifiant d'envoi tiré du message auquel on répond : une seule réponse de
 * l'agent par message du client, même si deux Mac tournent en même temps.
 */
export function idEnvoi(conversationId: string, refMessage: string): string {
  const h = createHash('sha256').update(`agent-messagerie:${conversationId}:${refMessage}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

/** Clé de l'agent : 32 caractères au moins, sinon l'API reste fermée. */
export function cleMessagerie(env: Record<string, string | undefined> = process.env): string | null {
  const k = env.AGENT_MESSAGERIE_KEY?.trim()
  return k && k.length >= 32 ? k : null
}

/** Ajoute une ligne à la note interne sans effacer ce que l'équipe a écrit. */
export function noteAvec(actuelle: string | null, ajout: string): string {
  const ligne = ajout.replace(/\s+/g, ' ').trim()
  const avant = (actuelle ?? '').trim()
  const place = 2000 - ligne.length - 1
  return avant ? `${ligne}\n${avant.slice(0, place)}` : ligne
}
