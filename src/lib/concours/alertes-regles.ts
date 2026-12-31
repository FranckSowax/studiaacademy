import { z } from 'zod'
import { type Concours, dateLongue, joursAvant, prochaineEcheance, statutAffiche, STATUTS } from './regles'

/** Règles des alertes « date publiée » et de la vérification quotidienne des dates. Pur, sans accès réseau ni base. */

type Dates = Pick<Concours, 'statut' | 'date_ouverture' | 'date_limite' | 'date_epreuve'>

/**
 * Vrai si la fiche attend encore sa date : ni close, ni déjà ouverte, ni disponible toute l'année.
 *
 * @example
 * attendDate({ statut: 'a_confirmer', date_ouverture: null, date_limite: null, date_epreuve: null }, '2026-12-31') // true
 */
export function attendDate(c: Dates, aujourdHui: string): boolean {
  const s = statutAffiche(c, aujourdHui)
  return (s === 'prevu' || s === 'a_confirmer') && prochaineEcheance(c, aujourdHui).date === null
}

/**
 * Vrai si l'on peut annoncer la date aux candidats.
 * WHY: une date « à confirmer » ou lue sur un site tiers ne part pas : un message WhatsApp ne se corrige pas.
 */
export function dateAnnoncable(c: Dates & Pick<Concours, 'fiabilite'>, aujourdHui: string): boolean {
  const s = statutAffiche(c, aujourdHui)
  return c.fiabilite === 'officiel' && (s === 'ouvert' || s === 'prevu') && prochaineEcheance(c, aujourdHui).date !== null
}

/**
 * Note de dates sans la mention « (vérifié le …) » écrite à la main.
 * WHY: la date de vérification s'affiche à côté et change chaque jour ; une date figée dans le texte la contredirait.
 *
 * @example
 * noteSansVerification('Avis pas encore publié (vérifié le 21/12/2026). Préparez-vous.') // 'Avis pas encore publié. Préparez-vous.'
 */
export function noteSansVerification(note: string | null): string | null {
  return note?.replace(/\s*\((?:date\s+)?vérifiée?s?\s+le\s+[^)]*\)/giu, '').trim() || null
}

/** Message WhatsApp envoyé quand la date est publiée. */
export function messageDatePubliee(
  c: Pick<Concours, 'intitule' | 'slug' | 'date_ouverture' | 'date_limite' | 'date_epreuve'>,
  nom: string | null,
  aujourdHui: string,
  siteUrl: string,
): string {
  const prenom = nom?.trim().split(/\s+/)[0]
  const ouvert = c.date_ouverture !== null && joursAvant(c.date_ouverture, aujourdHui) <= 0
  return [
    prenom ? `Bonjour ${prenom} 👋` : 'Bonjour 👋',
    `Les dates sont publiées pour « ${c.intitule} » :`,
    c.date_ouverture && `📅 ${ouvert ? 'Inscriptions ouvertes depuis le' : 'Ouverture des inscriptions :'} ${dateLongue(c.date_ouverture)}`,
    c.date_limite && `⏳ Clôture des inscriptions : ${dateLongue(c.date_limite)}`,
    c.date_epreuve && `📝 Épreuve : ${dateLongue(c.date_epreuve)}`,
    `Conditions, pièces à réunir et préparation : ${siteUrl.replace(/\/$/, '')}/concours/${c.slug}`,
    'Vous recevez ce message car vous avez demandé à être prévenu sur le site Studia Academy.',
  ]
    .filter(Boolean)
    .join('\n')
}

// ─── Vérification quotidienne par Cléo ───────────────────────────────

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date AAAA-MM-JJ attendue')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Date invalide')
  .nullable()
  .optional()

/** Une page officielle relue. Un champ absent garde sa valeur : seul ce qui a changé est envoyé. */
export const VerificationSchema = z
  .object({
    id: z.string().uuid().optional(),
    ref_agent: z.string().trim().regex(/^CC-\d{3,5}$/, 'ref_agent du type CC-001').optional(),
    statut: z.enum(STATUTS).optional(),
    date_ouverture: date,
    date_limite: date,
    date_epreuve: date,
    date_resultats: date,
    dates_note: z.string().trim().max(300).nullable().optional(),
    fiabilite: z.enum(['officiel', 'secondaire']).optional(),
    url_officielle: z.string().trim().url().max(500).regex(/^https?:\/\//i, 'URL http(s) attendue').optional(),
  })
  .strict()
  .refine((v) => v.id || v.ref_agent, 'id ou ref_agent obligatoire')
  // WHY: une date sans statut ni source laisserait la fiche « à confirmer », et l'alerte ne partirait jamais.
  .refine((v) => !(v.date_ouverture || v.date_limite || v.date_epreuve) || (v.statut && v.fiabilite), 'statut et fiabilite obligatoires avec une date')

export type Verification = z.output<typeof VerificationSchema>

export const LotVerificationSchema = z.object({ verifications: z.array(z.unknown()).min(1).max(100) })
