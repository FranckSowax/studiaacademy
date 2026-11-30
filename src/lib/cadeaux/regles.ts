// ============================================
// Offrir une formation — règles pures (sans E/S)
// ============================================
// Saisie d'une commande, contrôles, total, état d'un lien.

import { z } from 'zod'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { MONTANT_MAX, isAmountPayable } from '@/lib/ebilling/rules'

export const BENEFICIAIRES_MAX = 10
export const MESSAGE_MAX = 500

const texte = (max: number) => z.string().trim().min(1).max(max)
const optionnel = (max: number) => z.string().trim().max(max).optional()

/**
 * Corps accepté par la commande d'un cadeau.
 * WHY: `strictObject` partout — aucun champ de prix ou de montant n'est
 * accepté, le serveur relit le prix en base.
 */
export const BeneficiaireSchema = z.strictObject({
  prenom: texte(60),
  nom: texte(60),
  email: optionnel(200),
  phone: optionnel(30),
})
export type SaisieBeneficiaire = z.infer<typeof BeneficiaireSchema>

export const CommandeCadeauSchema = z.strictObject({
  cible: z.strictObject({ type: z.enum(['formation', 'evenement']), id: z.uuid() }),
  acheteur: z.strictObject({ nom: texte(120), phone: texte(30), email: optionnel(200) }),
  beneficiaires: z.array(BeneficiaireSchema).min(1).max(BENEFICIAIRES_MAX),
  message: optionnel(MESSAGE_MAX),
})
export type CommandeCadeau = z.infer<typeof CommandeCadeauSchema>

export interface BeneficiaireValide {
  prenom: string
  nom: string
  email: string | null
  phone: string | null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Contrôles qui dépassent la forme : moyen de contact, numéros valides,
 * doublons. Retourne les coordonnées nettoyées (e-mail en minuscules, numéro
 * normalisé).
 *
 * @example
 * const r = verifierCommande(CommandeCadeauSchema.parse(corps))
 * if (!r.ok) return refuse(r.error)
 */
export function verifierCommande(
  commande: CommandeCadeau,
):
  | { ok: true; acheteur: { nom: string; phone: string; email: string | null }; beneficiaires: BeneficiaireValide[] }
  | { ok: false; error: string } {
  const acheteurPhone = normalizePhone(commande.acheteur.phone)
  if (!isValidPhone(acheteurPhone)) return { ok: false, error: 'Votre numéro WhatsApp est invalide.' }
  const acheteurEmail = commande.acheteur.email?.toLowerCase() || null
  if (acheteurEmail && !EMAIL.test(acheteurEmail)) return { ok: false, error: 'Votre adresse e-mail est invalide.' }

  const beneficiaires: BeneficiaireValide[] = []
  const vus = new Set<string>()
  for (const saisie of commande.beneficiaires) {
    const r = verifierBeneficiaire(saisie)
    if (!r.ok) return r
    for (const cle of [r.beneficiaire.email, r.beneficiaire.phone]) {
      if (!cle) continue
      if (vus.has(cle)) return { ok: false, error: 'Deux bénéficiaires ont les mêmes coordonnées.' }
      vus.add(cle)
    }
    beneficiaires.push(r.beneficiaire)
  }
  return { ok: true, acheteur: { nom: commande.acheteur.nom, phone: acheteurPhone, email: acheteurEmail }, beneficiaires }
}

/**
 * Contrôle un bénéficiaire pris seul : au moins un moyen de contact, e-mail et
 * numéro valides ; rend ses coordonnées nettoyées. Sert à la commande et à la
 * correction par l'admin.
 * WHY: une seule définition des règles — la correction ne doit pas accepter
 * ce que la commande refuserait.
 *
 * @example
 * verifierBeneficiaire({ prenom: 'Awa', nom: 'Ndong', email: 'Awa@Exemple.test' })
 * // { ok: true, beneficiaire: { prenom: 'Awa', nom: 'Ndong', email: 'awa@exemple.test', phone: null } }
 */
export function verifierBeneficiaire(
  b: SaisieBeneficiaire,
): { ok: true; beneficiaire: BeneficiaireValide } | { ok: false; error: string } {
  const email = b.email?.toLowerCase() || null
  const phone = b.phone ? normalizePhone(b.phone) : null
  if (!email && !phone) return { ok: false, error: 'Indiquez un e-mail ou un numéro WhatsApp pour chaque bénéficiaire.' }
  if (email && !EMAIL.test(email)) return { ok: false, error: `L’adresse e-mail de ${b.prenom} est invalide.` }
  if (phone && !isValidPhone(phone)) return { ok: false, error: `Le numéro WhatsApp de ${b.prenom} est invalide.` }
  return { ok: true, beneficiaire: { prenom: b.prenom, nom: b.nom, email, phone } }
}

/**
 * Vrai si l'un des moyens de contact (e-mail ou numéro, déjà nettoyés) est
 * déjà porté par un autre bénéficiaire du même cadeau.
 *
 * @example
 * coordonneesDejaPrises({ email: 'a@x.ga', phone: null }, [{ email: 'a@x.ga', phone: null }]) // true
 */
export function coordonneesDejaPrises(
  b: { email: string | null; phone: string | null },
  autres: { email: string | null; phone: string | null }[],
): boolean {
  return autres.some((o) => (b.email !== null && o.email === b.email) || (b.phone !== null && o.phone === b.phone))
}

/**
 * Total d'un cadeau, ou pourquoi il ne peut pas être payé.
 *
 * @example
 * totalCadeau(95_000, 5) // { ok: true, montant: 475000 }
 */
export function totalCadeau(prix: number, nb: number): { ok: true; montant: number } | { ok: false; error: string } {
  if (!Number.isInteger(prix) || prix <= 0 || !Number.isInteger(nb) || nb < 1) {
    return { ok: false, error: 'Cette formation ne peut pas être offerte en ligne.' }
  }
  const montant = prix * nb
  if (isAmountPayable(montant)) return { ok: true, montant }
  const max = Math.floor(MONTANT_MAX / prix)
  return {
    ok: false,
    error:
      max >= 1
        ? `Le Mobile Money accepte jusqu’à 500 000 FCFA par paiement : ${max} bénéficiaire${max > 1 ? 's' : ''} au plus pour cette formation.`
        : 'Le prix de cette formation dépasse ce que le Mobile Money accepte en un paiement.',
  }
}

/**
 * Saisie du bénéficiaire d'un événement à l'activation : prénom, nom et
 * numéro WhatsApp. Ne fait confiance à rien — les valeurs viennent du
 * navigateur, de type inconnu.
 *
 * @example
 * nettoyerSaisiePlace({ prenom: ' Awa ', nom: 'Ndong', phone: '077123456' })
 * // { ok: true, prenom: 'Awa', nom: 'Ndong', phone: '24177123456' }
 */
export function nettoyerSaisiePlace(
  saisie: unknown,
): { ok: true; prenom: string; nom: string; phone: string } | { ok: false; error: string } {
  const s = (saisie && typeof saisie === 'object' ? saisie : {}) as Record<string, unknown>
  const prenom = typeof s.prenom === 'string' ? s.prenom.trim() : ''
  const nom = typeof s.nom === 'string' ? s.nom.trim() : ''
  if (!prenom || !nom) return { ok: false, error: 'Indiquez votre prénom et votre nom.' }
  if (prenom.length > 60 || nom.length > 60) return { ok: false, error: 'Prénom et nom : 60 caractères au plus.' }
  const phone = normalizePhone(typeof s.phone === 'string' ? s.phone : '')
  if (!isValidPhone(phone)) return { ok: false, error: 'Numéro WhatsApp invalide.' }
  return { ok: true, prenom, nom, phone }
}

export type StatutBeneficiaire ='en_attente' | 'envoye' | 'active' | 'annule'
export type StatutCadeau = 'en_attente_paiement' | 'paye' | 'annule'
export type EtatLien = 'activable' | 'deja_active' | 'expire' | 'indisponible'

/** Jour (AAAA-MM-JJ) d'un instant ISO, lu à Libreville (UTC+1). */
function jourLibreville(iso: string): string {
  const t = Date.parse(iso)
  // Repli : une valeur illisible garde ses dix premiers caractères.
  return Number.isNaN(t) ? iso.slice(0, 10) : new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Libreville' })
}

/**
 * Ce que le lien d'un bénéficiaire permet aujourd'hui. `aujourdhui` est la date
 * du jour à Libreville (AAAA-MM-JJ).
 * WHY: `indisponible` répond comme une page introuvable — un lien désactivé
 * ne dit rien de ce qu'il était. La date de l'événement est ramenée au même
 * fuseau que « aujourd'hui » : en UTC, un événement après 23 h expirerait
 * une heure trop tôt.
 */
export function etatLien(
  lien: { statut: StatutBeneficiaire; cadeauStatut: StatutCadeau; dateEvenement: string | null },
  aujourdhui: string,
): EtatLien {
  if (lien.statut === 'active') return 'deja_active'
  if (lien.statut !== 'envoye' || lien.cadeauStatut !== 'paye') return 'indisponible'
  if (lien.dateEvenement && jourLibreville(lien.dateEvenement) < aujourdhui) return 'expire'
  return 'activable'
}
