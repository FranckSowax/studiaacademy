// ============================================
// Copilote — réglages (pur, partagé serveur / interface)
// ============================================
// Stockés dans wa_settings, clé « copilot_settings ». Le contenu est du jsonb
// libre : chaque champ absent ou invalide reprend sa valeur par défaut à la
// lecture. Rien ici ne demande de redéployer.

export const COPILOT_SETTINGS_KEY = 'copilot_settings'

export interface CopilotSettings {
  /** Interrupteur général : coupé, la messagerie fonctionne exactement comme avant. */
  enabled: boolean
  /** Nombre de derniers messages lus par l'analyse. */
  analysisMessages: number
  /** Analyses au plus par conversation et par jour (borne les coûts). */
  analysesPerConversationPerDay: number
  /** Demandes de réponses suggérées au plus par conversation et par jour. */
  suggestionsPerConversationPerDay: number
  /** Délai, en heures, après lequel une relance proposée devient due. */
  followUpAfterHours: number
  /** Durée de vie du verrou d'analyse, en secondes. */
  lockSeconds: number
  /** Jade répond seule aux clients (coupée aussi quand le copilote est coupé). */
  jadeEnabled: boolean
  /** Réponses de Jade au plus par conversation et par 24 h. */
  jadeRepliesPerConversationPerDay: number
  /** Heures de silence de Jade après un message d'un humain de l'équipe ou un passage de main. */
  jadeQuietHours: number
}

type NumericSetting = Exclude<keyof CopilotSettings, 'enabled' | 'jadeEnabled'>

export const DEFAULT_COPILOT_SETTINGS: CopilotSettings = {
  enabled: true,
  analysisMessages: 40,
  analysesPerConversationPerDay: 6,
  suggestionsPerConversationPerDay: 20,
  followUpAfterHours: 48,
  lockSeconds: 120,
  jadeEnabled: true,
  jadeRepliesPerConversationPerDay: 40,
  jadeQuietHours: 24,
}

/** Bornes de chaque réglage numérique [min, max]. */
export const SETTING_BOUNDS: Record<NumericSetting, [number, number]> = {
  analysisMessages: [10, 80],
  analysesPerConversationPerDay: [1, 50],
  suggestionsPerConversationPerDay: [1, 200],
  followUpAfterHours: [1, 720],
  lockSeconds: [30, 900],
  jadeRepliesPerConversationPerDay: [1, 200],
  jadeQuietHours: [1, 168],
}

const NUMERIC_KEYS = Object.keys(SETTING_BOUNDS) as NumericSetting[]

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

/** Fusionne `source` sur `base` : seuls les champs valides de `source` passent. */
function overlay(base: CopilotSettings, source: Record<string, unknown>): CopilotSettings {
  const out: CopilotSettings = { ...base }
  if (typeof source.enabled === 'boolean') out.enabled = source.enabled
  if (typeof source.jadeEnabled === 'boolean') out.jadeEnabled = source.jadeEnabled
  for (const key of NUMERIC_KEYS) {
    const v = source[key]
    const [min, max] = SETTING_BOUNDS[key]
    if (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max) out[key] = v
  }
  return out
}

/**
 * Relit des réglages quelconques : champ absent ou invalide → défaut.
 * `forceOff` (variable d'environnement INBOX_COPILOT_DISABLED) coupe le
 * copilote quoi que dise la base : c'est l'arrêt d'urgence.
 *
 * @example
 * readCopilotSettings({ enabled: false, lockSeconds: 5 })
 * // { ...DEFAULT_COPILOT_SETTINGS, enabled: false }
 */
export function readCopilotSettings(raw: unknown, forceOff = false): CopilotSettings {
  const settings = overlay(DEFAULT_COPILOT_SETTINGS, asObject(raw))
  return forceOff ? { ...settings, enabled: false } : settings
}

/**
 * Applique une modification partielle venue de l'écran d'administration.
 * Champs invalides ou inconnus ignorés : la valeur courante reste.
 *
 * @example
 * patchCopilotSettings(DEFAULT_COPILOT_SETTINGS, { enabled: false, lockSeconds: 'x' }).enabled // false
 */
export function patchCopilotSettings(current: CopilotSettings, patch: unknown): CopilotSettings {
  return overlay(current, asObject(patch))
}

/**
 * Horodatage avant lequel un verrou d'analyse est périmé : un verrou posé
 * avant cette date peut être repris.
 *
 * @example
 * lockExpiredBefore(new Date('2026-12-17T10:00:00Z'), 120) // '2026-12-17T09:58:00.000Z'
 */
export function lockExpiredBefore(now: Date, lockSeconds: number): string {
  return new Date(now.getTime() - lockSeconds * 1000).toISOString()
}

/** Vrai si un verrou posé à `lockedAt` est libre à `now`. */
export function isLockFree(lockedAt: string | null, now: Date, lockSeconds: number): boolean {
  if (!lockedAt) return true
  const t = new Date(lockedAt).getTime()
  return Number.isNaN(t) || t < now.getTime() - lockSeconds * 1000
}
