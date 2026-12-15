// ============================================
// Agent marketing (« Maya ») : règles PURES, sans base ni réseau
// ============================================
// Chaque publication préparée par l'agent part seule sur WhatsApp dans la discussion de validation
// (variable MARKETING_VALIDATION_WHATSAPP : groupe ou numéro), avec un lien signé vers /valider-post.
// Les membres du groupe votent d'un clic (MARKETING_NB_VOTANTS, 5 par défaut) ; la publication passe « valide » à SEUIL_VALIDATION oui.
// Rien n'est publié sans le statut « valide ».

import { createHmac, timingSafeEqual } from 'node:crypto'
import { isValidPhone, normalizePhone, toChatId } from '@/lib/whatsapp'

export const STATUTS = ['en_attente', 'valide', 'refuse', 'publie', 'echec'] as const
export type Statut = (typeof STATUTS)[number]
export const CANAUX = ['linkedin', 'linkedin_franck', 'facebook', 'instagram', 'tiktok', 'gbp', 'diffusion', 'whatsapp', 'youtube'] as const

/**
 * Discussion WhatsApp de validation, ou null si la variable est absente ou invalide.
 * Un groupe (identifiant « …@g.us ») est accepté tel quel ; sinon c'est un numéro.
 */
export function validationChatId(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.MARKETING_VALIDATION_WHATSAPP?.trim()
  if (!raw) return null
  if (/^[\d-]+@g\.us$/.test(raw)) return raw
  const phone = normalizePhone(raw)
  return isValidPhone(phone) ? toChatId(phone) : null
}

/**
 * Publication directe (MARKETING_PUBLICATION_DIRECTE=1, décision de Franck du 15/12) : plus de vote,
 * chaque publication est enregistrée « valide » et seuls ses médias (design, vidéos) partent dans le groupe.
 */
export const publicationDirecte = (env: NodeJS.ProcessEnv = process.env) => env.MARKETING_PUBLICATION_DIRECTE?.trim() === '1'

/** Nombre de validations nécessaires pour qu'une publication parte (vote du groupe). */
export const SEUIL_VALIDATION = 3

/** Nombre de membres qui votent dans le groupe (MARKETING_NB_VOTANTS, 5 par défaut). */
export function nbVotants(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number.parseInt(env.MARKETING_NB_VOTANTS ?? '', 10)
  return Number.isFinite(n) && n >= SEUIL_VALIDATION && n <= 50 ? n : 5
}

/** Cookie qui garde l'identifiant anonyme du votant. */
export const COOKIE_VOTANT = 'mv_votant'

/** Identifiant anonyme de votant, gardé dans un cookie du navigateur (pas de saisie de numéro). */
export const estIdVotant = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v)

export type Vote = 'valide' | 'refuse'

/**
 * Issue du vote : « valide » dès SEUIL validations, « refuse » dès que le seuil ne peut plus
 * être atteint (avec 5 votants : 3 refus), sinon toujours en attente.
 */
export function issueVote(votes: Vote[], nbVotants: number, seuil = SEUIL_VALIDATION): 'valide' | 'refuse' | 'en_attente' {
  const oui = votes.filter((v) => v === 'valide').length
  const non = votes.length - oui
  if (oui >= seuil) return 'valide'
  if (nbVotants - non < seuil) return 'refuse'
  return 'en_attente'
}

/** Signature du lien de validation d'une publication (HMAC, 32 caractères). */
export const signaturePost = (secret: string, id: string) => createHmac('sha256', secret).update(`marketing.${id}`).digest('hex').slice(0, 32)

export function verifierSignaturePost(secret: string, id: string | null, signature: string | null): boolean {
  if (!id || !signature) return false
  const a = Buffer.from(signaturePost(secret, id))
  const b = Buffer.from(signature)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function lienValidation(base: string, secret: string, id: string): string {
  return `${base.replace(/\/$/, '')}/valider-post?p=${id}&s=${signaturePost(secret, id)}`
}

export interface PostEntree {
  numero: number
  canaux: string[]
  texte: string
  sondage: { question: string; options: string[] } | null
  media_ids: string[]
  publier_le: string | null
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})

/** Valide une publication envoyée par l'agent ; renvoie une erreur lisible sinon. */
export function lirePost(raw: unknown): { ok: true; post: PostEntree } | { ok: false; error: string } {
  const o = obj(raw)
  const numero = Number(o.numero)
  if (!Number.isInteger(numero) || numero < 1 || numero > 200) return { ok: false, error: '« numero » entre 1 et 200 attendu.' }
  const texte = typeof o.texte === 'string' ? o.texte.trim() : ''
  if (!texte || texte.length > 5000) return { ok: false, error: `Post ${numero} : « texte » de 1 à 5000 caractères attendu.` }
  const canaux = Array.isArray(o.canaux) ? [...new Set(o.canaux.filter((c): c is string => typeof c === 'string' && (CANAUX as readonly string[]).includes(c)))] : []
  if (!canaux.length) return { ok: false, error: `Post ${numero} : au moins un canal parmi ${CANAUX.join(', ')}.` }
  const s = obj(o.sondage)
  const question = typeof s.question === 'string' ? s.question.trim().slice(0, 140) : ''
  const options = Array.isArray(s.options) ? s.options.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 30)).slice(0, 4) : []
  const sondage = question && options.length >= 2 ? { question, options } : null
  const media_ids = Array.isArray(o.media_ids) ? o.media_ids.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)).slice(0, 10) : []
  const publier_le = typeof o.publier_le === 'string' && !Number.isNaN(Date.parse(o.publier_le)) ? new Date(o.publier_le).toISOString() : null
  return { ok: true, post: { numero, canaux, texte, sondage, media_ids, publier_le } }
}

const NOMS: Record<string, string> = {
  linkedin: 'LinkedIn (page)', linkedin_franck: 'LinkedIn (Franck)', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok',
  gbp: 'Google', diffusion: 'Diffusion WhatsApp', whatsapp: 'Chaîne WhatsApp', youtube: 'YouTube',
}

/** Message WhatsApp de validation d'une publication. */
export function messageValidation(p: PostEntree, lot: string, lien: string): string {
  const quand = p.publier_le
    ? new Date(p.publier_le).toLocaleString('fr-FR', { timeZone: 'Africa/Libreville', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : 'dès validation'
  const lignes = [
    `📣 *Publication n° ${p.numero}* · lot du ${lot}`,
    `Canaux : ${p.canaux.map((c) => NOMS[c] ?? c).join(', ')} · ${quand}`,
    '',
    p.texte,
  ]
  if (p.sondage) lignes.push('', `📊 Sondage : ${p.sondage.question}`, ...p.sondage.options.map((o, i) => `  ${i + 1}. ${o}`))
  lignes.push('', `🗳️ Votez ici (${SEUIL_VALIDATION} validations nécessaires) : ${lien}`)
  return lignes.join('\n').slice(0, 4096)
}

/** Identité enregistrée comme auteur des fichiers ajoutés par l'agent. */
export const IDENTITE_AGENT = { id: 'agent-marketing', name: 'Maya (agent marketing)', role: 'admin' as const }

/** Hôtes d'où l'agent peut faire importer un fichier par URL (générateurs d'images et site). */
const HOTES_AUTORISES = [/\.cloudfront\.net$/, /(^|\.)higgsfield\.ai$/, /(^|\.)studia\.academy$/, /\.supabase\.co$/]

export function urlImportable(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && HOTES_AUTORISES.some((re) => re.test(u.hostname)) ? u : null
  } catch {
    return null
  }
}

