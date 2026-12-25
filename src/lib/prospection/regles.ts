import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { CANAUX_MESSAGE, ETAPES, REPERE_LIEN } from './etapes'

export {
  attendValidation, CANAUX_MESSAGE, ETAPES, LIBELLES_ETAPES, RAISON_VALIDATION, REPERE_ESSAI, REPERE_LIEN, type CanalMessage, type Etape,
} from './etapes'

/**
 * Règles de la prospection des entreprises : forme des données envoyées par l'agent,
 * étapes du pipeline, mode d'envoi, pieds de message et lien de désinscription.
 * Pur (aucun accès réseau ni base) : testable tel quel.
 */

const url = z.string().trim().url().max(400).refine((v) => /^https?:\/\//i.test(v), 'URL http(s) attendue')
const texte = (max: number) => z.string().trim().min(1).max(max)
const facultatif = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined))

export const ContactSchema = z
  .object({
    nom: texte(120),
    fonction: facultatif(120),
    email: z.string().trim().toLowerCase().email().max(160).optional(),
    whatsapp: z.string().trim().min(6).max(30).optional(),
    linkedin_url: url.optional(),
    // WHY: règle de conformité — une coordonnée sans source publique n'entre pas dans la base.
    source_url: url,
    source_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    principal: z.boolean().optional().default(false),
  })
  .refine((c) => c.email || c.whatsapp || c.linkedin_url, { message: 'Au moins un canal de contact.' })

export const MessageSchema = z.object({
  canal: z.enum(CANAUX_MESSAGE),
  /** Indice du destinataire dans `contacts` (création) ; à défaut, le contact principal. */
  contact: z.number().int().min(0).max(19).optional(),
  /** Identifiant d'un contact déjà enregistré (suivi). */
  contact_id: z.string().uuid().optional(),
  objet: facultatif(160),
  contenu: texte(3000),
})

export const BriefSchema = z.object({
  resume: texte(1200),
  potentiel: texte(800),
  besoins: z.array(texte(200)).max(10).default([]),
  declencheurs: z.array(texte(300)).max(10).default([]),
  sources: z.array(z.object({ url, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })).min(1).max(20),
})

export const CreationSchema = z.object({
  /** Même forme que la fiche du diagnostic (/entreprise/diagnostic). */
  fiche: z.record(z.string(), z.unknown()),
  site_web: url.optional(),
  linkedin_url: url.optional(),
  score: z.number().int().min(0).max(100),
  brief: BriefSchema,
  contacts: z.array(ContactSchema).min(1).max(20),
  messages: z.array(MessageSchema).max(6).default([]),
})
export type Creation = z.output<typeof CreationSchema>
export type ContactSaisi = z.output<typeof ContactSchema>
export type MessageSaisi = z.output<typeof MessageSchema>
export type Brief = z.output<typeof BriefSchema>

export const SuiviSchema = z.object({
  etape: z.enum(ETAPES).optional(),
  note: facultatif(2000),
  score: z.number().int().min(0).max(100).optional(),
  contacts: z.array(ContactSchema).max(10).default([]),
  messages: z.array(MessageSchema).max(6).default([]),
})
export type Suivi = z.output<typeof SuiviSchema>

/**
 * Nom d'entreprise comparable : minuscules, sans accents, ponctuation ni forme juridique.
 * Sert à éviter de créer deux fois la même entreprise.
 *
 * @example
 * nomComparable('S.E.E.G. SA') // 'seeg'
 */
export function nomComparable(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, '')
    .replace(/\b(sa|sas|sarl|sasu|su|gie|ltd|inc|groupe|group)\b/g, ' ')
    .replace(/\s+/g, '')
}

/**
 * Clé d'un profil LinkedIn : adresse décodée, sans paramètres, pays ni barre finale ; null si ce n'en est pas une.
 *
 * @example
 * cleLinkedin('https://ga.linkedin.com/in/awa-t%C3%A9st/?trk=x') // 'in/awa-tést'
 */
export function cleLinkedin(adresse: string | null | undefined): string | null {
  try {
    const u = new URL(adresse ?? '')
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null
    const chemin = decodeURIComponent(u.pathname).normalize('NFC').toLowerCase().replace(/^\/+|\/+$/g, '')
    return chemin || null
  } catch {
    return null
  }
}

// ---------- Mode d'envoi ----------

export interface Plafonds {
  email: number
  whatsapp: number
}

const entierPositif = (v: string | undefined, defaut: number) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 ? n : defaut
}

/** Envoi automatique par défaut (décision de Franck, 14/12/2026) ; PROSPECTION_ENVOI_AUTO=0 le coupe. */
export function envoiAutomatique(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PROSPECTION_ENVOI_AUTO !== '0'
}

/** Plafonds quotidiens : 20 emails et 10 WhatsApp par défaut. */
export function plafonds(env: NodeJS.ProcessEnv = process.env): Plafonds {
  return {
    email: entierPositif(env.PROSPECTION_EMAILS_PAR_JOUR, 20),
    whatsapp: entierPositif(env.PROSPECTION_WHATSAPP_PAR_JOUR, 10),
  }
}

/** Délai minimal entre deux messages à un même contact. */
export const DELAI_ENTRE_MESSAGES_H = 72

/**
 * Les envois automatiques partent en heures ouvrées à Libreville (UTC+1, sans heure d'été) :
 * du lundi au vendredi, de 8 h à 18 h.
 */
export function heureOuvree(maintenant: Date = new Date()): boolean {
  const libreville = new Date(maintenant.getTime() + 3_600_000)
  const jour = libreville.getUTCDay()
  const heure = libreville.getUTCHours()
  return jour >= 1 && jour <= 5 && heure >= 8 && heure < 18
}

// ---------- Désinscription ----------

/** Clé de l'agent : 32 caractères au moins, sinon l'accès de l'agent est fermé. */
export function cleAgent(env: NodeJS.ProcessEnv = process.env): string | null {
  const k = env.AGENT_PROSPECTION_KEY
  return k && k.length >= 32 ? k : null
}

function egal(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Vrai si l'en-tête `Authorization: Bearer …` porte la clé de l'agent. */
export function autoriseAgent(entete: string | null, cle: string | null): boolean {
  if (!cle || !entete?.startsWith('Bearer ')) return false
  return egal(entete.slice(7).trim(), cle)
}

export const signatureDesinscription = (secret: string, contactId: string) =>
  createHmac('sha256', secret).update(`desinscription.${contactId}`).digest('hex').slice(0, 32)

export function verifierDesinscription(secret: string, contactId: string | null, signature: string | null): boolean {
  if (!contactId || !signature || !/^[0-9a-f-]{36}$/.test(contactId)) return false
  return egal(signatureDesinscription(secret, contactId), signature)
}

const siteUrl = (env: NodeJS.ProcessEnv) => (env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')

export function lienDesinscription(secret: string, contactId: string, env: NodeJS.ProcessEnv = process.env): string {
  return `${siteUrl(env)}/desinscription?c=${contactId}&s=${signatureDesinscription(secret, contactId)}`
}

// ---------- Rédaction finale ----------

/** Remplace le repère du lien ; null si le message en a besoin et que le lien manque. */
export function avecLien(contenu: string, lien: string | null): string | null {
  if (!contenu.includes(REPERE_LIEN)) return contenu
  return lien ? contenu.split(REPERE_LIEN).join(lien) : null
}

/**
 * Pied d'email : identité de l'expéditeur, origine des coordonnées, désinscription.
 * `origineExacte` remplace la phrase tirée de `sourceUrl` quand l'adresse n'y est pas publiée.
 */
export function piedEmail(lienStop: string, sourceUrl: string, origineExacte?: string | null, env: NodeJS.ProcessEnv = process.env): string {
  let origine = 'une source publique'
  try {
    origine = new URL(sourceUrl).hostname.replace(/^www\./, '')
  } catch {
    // source illisible : formulation générique
  }
  return (
    `\n\n--\nStudia Academy — formations IA et numérique, Libreville (Gabon)\n${siteUrl(env)}\n\n` +
    `${origineExacte ?? `Vous recevez ce message à titre professionnel : vos coordonnées sont publiées sur ${origine}.`} ` +
    `Pour ne plus recevoir de message de Studia Academy : ${lienStop}`
  )
}

export const PIED_WHATSAPP = '\n\nStudia Academy, Libreville — répondez STOP pour ne plus recevoir nos messages.'
