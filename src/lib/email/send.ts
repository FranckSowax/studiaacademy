// ============================================
// Envoi d'email transactionnel (serveur uniquement)
// ============================================
// Fournisseur : Resend (API HTTP, sans dépendance). Variables :
// RESEND_API_KEY, EMAIL_FROM (ex. « Studia Academy <equipe@studia.ga> »).

const RESEND_URL = 'https://api.resend.com/emails'
const REQUEST_TIMEOUT_MS = 10_000

export interface EmailMessage {
  to: string
  subject: string
  text: string
  /** Version HTML facultative ; le texte reste envoyé comme repli. */
  html?: string
  /** Expéditeur propre à ce message (sinon EMAIL_FROM). */
  from?: string
  /** Adresse de réponse. */
  replyTo?: string
  /** En-têtes supplémentaires (ex. List-Unsubscribe). */
  headers?: Record<string, string>
}

/** true si l'email est configuré (clé + expéditeur). */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)
}

/**
 * Envoie un email texte. Retourne true si accepté par le fournisseur.
 * Ne lève jamais ; ne journalise ni l'adresse ni le contenu.
 *
 * @example
 * await sendEmail({ to: 'awa@studia.ga', subject: 'Code', text: '123456' })
 */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY
  const from = message.from || process.env.EMAIL_FROM
  if (!apiKey || !from) {
    console.warn('[email] RESEND_API_KEY / EMAIL_FROM absents, envoi ignoré')
    return false
  }
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        ...(message.headers ? { headers: message.headers } : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error(`[email] envoi refusé ${res.status}`)
      return false
    }
    return true
  } catch (error) {
    console.error('[email] exception envoi:', error instanceof Error ? error.name : 'unknown')
    return false
  }
}

const RESEND_BATCH_URL = 'https://api.resend.com/emails/batch'
/** Limite de l'endpoint batch de Resend. */
export const BATCH_MAX = 100
const BATCH_TIMEOUT_MS = 30_000
const BATCH_RETRY_DELAY_MS = 1_500

/**
 * - `ok: true` : lot accepté ; `acceptes` = nombre d'identifiants renvoyés.
 * - `incertain: true` : la requête n'a pas abouti (délai, réseau) ; une partie
 *   des e-mails a pu partir. L'appelant ne doit pas renvoyer le lot à l'aveugle.
 */
export type BatchResult = { ok: true; acceptes: number } | { ok: false; incertain: boolean }

const attendre = (ms: number) => new Promise((fin) => setTimeout(fin, ms))

/**
 * Envoie jusqu'à 100 e-mails en un seul appel à l'endpoint batch de Resend.
 * Le lot est atomique côté Resend (validation stricte) : tout est accepté ou
 * rien. Un 429 ou un 5xx donne lieu à UN nouvel essai, avec la même clé
 * d'idempotence. Ne lève jamais ; ne journalise ni adresse ni contenu.
 *
 * @example
 * const r = await sendEmailBatch(messages, { idempotencyKey: relanceId })
 * if (r.ok) console.log(r.acceptes)
 */
export async function sendEmailBatch(messages: EmailMessage[], options: { idempotencyKey?: string } = {}): Promise<BatchResult> {
  const apiKey = process.env.RESEND_API_KEY
  const fromDefaut = process.env.EMAIL_FROM
  if (!apiKey || !fromDefaut) {
    console.warn('[email] RESEND_API_KEY / EMAIL_FROM absents, lot ignoré')
    return { ok: false, incertain: false }
  }
  if (messages.length === 0 || messages.length > BATCH_MAX) {
    console.error(`[email] lot de taille invalide (${messages.length})`)
    return { ok: false, incertain: false }
  }
  const body = JSON.stringify(
    messages.map((m) => ({
      from: m.from || fromDefaut,
      to: [m.to],
      subject: m.subject,
      text: m.text,
      ...(m.html ? { html: m.html } : {}),
      ...(m.replyTo ? { reply_to: m.replyTo } : {}),
      ...(m.headers ? { headers: m.headers } : {}),
    })),
  )
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
  // WHY: Resend rejoue la première réponse réussie pour une même clé (24 h) :
  // le nouvel essai ne peut pas envoyer le lot deux fois.
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey

  for (let essai = 1; essai <= 2; essai++) {
    let res: Response
    try {
      res = await fetch(RESEND_BATCH_URL, { method: 'POST', headers, body, signal: AbortSignal.timeout(BATCH_TIMEOUT_MS) })
    } catch (error) {
      console.error('[email] exception lot:', error instanceof Error ? error.name : 'unknown')
      return { ok: false, incertain: true }
    }
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as { data?: unknown } | null
      const acceptes = Array.isArray(json?.data) ? json.data.length : messages.length
      return { ok: true, acceptes }
    }
    const reessayable = res.status === 429 || res.status >= 500
    console.error(`[email] lot refusé ${res.status}${reessayable && essai === 1 ? ', nouvel essai' : ''}`)
    if (!reessayable || essai === 2) return { ok: false, incertain: false }
    await attendre(BATCH_RETRY_DELAY_MS)
  }
  return { ok: false, incertain: false }
}
