// ============================================
// Rate limiting persistant (Postgres) — partagé entre instances
// (serveur uniquement, s'appuie sur public.check_rate_limit)
// ============================================

import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'

export interface RateLimitRule {
  /** Nombre d'actions autorisées dans la fenêtre. */
  limit: number
  /** Durée de la fenêtre en secondes. */
  windowSeconds: number
}

/** Règles centralisées : ajuster ici plutôt que dans chaque route. */
export const RATE_LIMITS = {
  /** Envois WhatsApp vers un même numéro (tous parcours confondus). */
  whatsappPerRecipient: { limit: 5, windowSeconds: 3600 },
  /** Réservations présentiel depuis une même IP. */
  reservationPerIp: { limit: 5, windowSeconds: 3600 },
  /** Demandes publiques du site (contact, partenariat, devis, accusés) depuis une même IP. */
  siteRequestPerIp: { limit: 5, windowSeconds: 3600 },
  /** Démarrages de devoir QCM depuis une même IP (anti-force brute du code classe). */
  qcmStartPerIp: { limit: 30, windowSeconds: 600 },
  /** Notifications parent déclenchées depuis une même IP. */
  parentNotifPerIp: { limit: 10, windowSeconds: 3600 },
  /** Appels IA coûteux (OCR, extraction d'URL, génération) par utilisateur. */
  aiPerUser: { limit: 30, windowSeconds: 3600 },
  /** Demandes de code de connexion équipe depuis une même IP. */
  staffOtpRequestPerIp: { limit: 10, windowSeconds: 900 },
  /** Demandes de code pour un même identifiant (email / numéro). */
  staffOtpRequestPerIdentifier: { limit: 3, windowSeconds: 900 },
  /** Saisies de code depuis une même IP (anti-force brute, en plus du plafond par code). */
  staffOtpVerifyPerIp: { limit: 20, windowSeconds: 900 },
  /** Tickets d'entrée Studia Live demandés par un même formateur ou admin. */
  liveFormateurTicketPerUser: { limit: 5, windowSeconds: 60 },
  /** Messages de l'espace formateur, par auteur (formateur ou admin). */
  formateurMessagePerAuthor: { limit: 30, windowSeconds: 3600 },
  /** Formations proposées sur /formateurs depuis une même IP. */
  depotFormateurPerIp: { limit: 5, windowSeconds: 3600 },
  /** Essais de 24 h demandés sur /formateurs depuis une même IP. */
  essaiFormateurPerIp: { limit: 5, windowSeconds: 3600 },
  /** Ouvertures d'un même essai. */
  essaiFormateurPerJeton: { limit: 40, windowSeconds: 3600 },
  /** Ouvertures d'un même essai de 48 h (prospects). */
  essaiProspectPerJeton: { limit: 40, windowSeconds: 3600 },
  /** E-mails de test qu'un admin s'envoie depuis la prospection. */
  testEmailProspectionPerUser: { limit: 10, windowSeconds: 3600 },
  /** Gestes sur un dossier de formateur (supports, accord), par lien de suivi. */
  depotFormateurPerJeton: { limit: 40, windowSeconds: 3600 },
  /** Gestes d'un candidat sur son dossier de concours (pièces, rendez-vous), par lien de suivi. */
  dossierConcoursPerJeton: { limit: 120, windowSeconds: 3600 },
  /** Inscriptions et retraits d'alerte « date publiée » d'un même compte. */
  alerteConcoursPerUser: { limit: 40, windowSeconds: 3600 },
  /** Envois de rapports WhatsApp par professeur. */
  teacherSendPerUser: { limit: 200, windowSeconds: 86_400 },
  // Demandes de diagnostic IA : 3 par compte et par jour.
  diagnosticDemandePerUser: { limit: 3, windowSeconds: 86_400 },
  // Réponses au diagnostic IA. Par adresse IP : large, tout un service répond derrière la même adresse.
  diagnosticReponsePerIp: { limit: 300, windowSeconds: 3600 },
  // Par questionnaire : borne haute contre un envoi en masse.
  diagnosticReponsePerCode: { limit: 3000, windowSeconds: 86_400 },
} as const satisfies Record<string, RateLimitRule>

/** Générations de diagnostic par jour, tous admins confondus (DIAGNOSTIC_GENERATION_DAILY_CAP, 20 par défaut). */
export function plafondGenerationDiagnostic(): RateLimitRule {
  const lu = Number(process.env.DIAGNOSTIC_GENERATION_DAILY_CAP)
  return { limit: Number.isInteger(lu) && lu > 0 ? lu : 20, windowSeconds: 86_400 }
}

/**
 * Consomme une unité du quota `key`. Retourne true si l'action est permise.
 * Échec fermé : si la base est indisponible, l'action est refusée.
 *
 * @example
 * if (!(await consumeRateLimit(`ai:${user.id}`, RATE_LIMITS.aiPerUser))) {
 *   return NextResponse.json({ error: 'Trop de requêtes' }, { status: 429 })
 * }
 */
export async function consumeRateLimit(key: string, rule: RateLimitRule): Promise<boolean> {
  const admin = createAdminClient()
  const { data, error } = await admin.rpc('check_rate_limit', {
    p_key: key,
    p_limit: rule.limit,
    p_window_seconds: rule.windowSeconds,
  })
  if (error) {
    // WHY: échec fermé — un quota non vérifiable ne doit pas ouvrir la porte au spam.
    console.error('[rate-limit] check_rate_limit indisponible:', error.code)
    return false
  }
  return data === true
}

/**
 * IP du client derrière le proxy Railway / Cloudflare.
 * Première valeur de X-Forwarded-For, sinon X-Real-IP.
 */
export function clientIpFrom(h: Headers): string {
  const forwarded = h.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || h.get('x-real-ip')?.trim() || 'unknown'
}

/** Variante pour les server actions (lit les en-têtes de la requête courante). */
export async function currentClientIp(): Promise<string> {
  return clientIpFrom(await headers())
}
