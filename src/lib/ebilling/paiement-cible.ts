// ============================================
// Paiement Mobile Money intégré d'une inscription — serveur uniquement
// ============================================
// Formations en ligne (formation_enrollments) et présentiel / événements
// (presentiel_reservations). Le déroulé est dans `flux.ts`. Le montant est
// fourni par la route appelante, qui le lit en base ; il n'est jamais accepté
// du navigateur. Quand le paiement est confirmé, l'accès est ouvert dans la
// même transaction et le message WhatsApp de confirmation part une seule fois.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { ouvrirAccesApresPaiement } from '@/lib/concours/acces-prepa'
import { annoncerPaiementConcours } from '@/lib/concours/annonce-paiement'
import { ouvrirDossier } from '@/lib/concours/suivi'
import { dateEvenement } from '@/lib/events/rules'
// WHY: envoi.ts n'importe jamais ce fichier — pas de cycle.
import { envoyerCadeau, lireCible } from '@/lib/cadeaux/envoi'
import {
  COLONNES_LIGNE,
  lancerLigne,
  reconcilierDepot,
  type Admin,
  type Depot,
  type LancementResult,
  type LignePaiement,
  type ReconcileReport,
} from './flux'

export type CibleType = 'formation_enrollment' | 'presentiel_reservation' | 'cadeau' | 'concours_inscription'

// WHY: un cadeau n'a pas de table d'inscription — son montant vient de `cadeaux`.
const TABLES: Record<Exclude<CibleType, 'cadeau'>, string> = {
  formation_enrollment: 'formation_enrollments',
  presentiel_reservation: 'presentiel_reservations',
  concours_inscription: 'concours_inscriptions',
}

const RECONCILE_BUDGET_MS = 120_000

interface CibleLigne extends LignePaiement {
  cible_type: CibleType
  cible_id: string
}

async function formationDe(admin: Admin, ligne: CibleLigne) {
  const { data } = await admin.from('formation_enrollments').select('phone, formations(titre, slug)').eq('id', ligne.cible_id).maybeSingle()
  const formation = (data?.formations ?? null) as unknown as { titre: string; slug: string } | null
  return { phone: (data?.phone as string | null) ?? null, formation }
}

async function concoursDe(admin: Admin, ligne: CibleLigne) {
  const { data } = await admin
    .from('concours_inscriptions')
    .select('nom, telephone, email, concours(intitule, slug)')
    .eq('id', ligne.cible_id)
    .maybeSingle()
  if (!data) return null
  const concours = data.concours as unknown as { intitule: string; slug: string } | null
  return {
    nom: data.nom as string,
    telephone: (data.telephone as string | null) ?? null,
    email: (data.email as string | null) ?? null,
    intitule: concours?.intitule ?? 'votre concours',
    slug: concours?.slug ?? null,
  }
}

/** Message WhatsApp de confirmation, identique à celui d'une validation par l'équipe. */
async function notifier(admin: Admin, ligne: CibleLigne): Promise<void> {
  // WHY: les messages d'un cadeau partent de `envoyerCadeau`, jamais d'ici.
  if (ligne.cible_type === 'cadeau') return
  try {
    if (ligne.cible_type === 'concours_inscription') {
      const c = await concoursDe(admin, ligne)
      // Accès à la formation de la formule payée, quand la fiche en a une.
      const acces = await ouvrirAccesApresPaiement(admin, ligne.cible_id)
      // Le dossier de suivi s'ouvre avec le paiement ; en cas d'échec, le passage horaire s'en charge.
      await ouvrirDossier(admin, ligne.cible_id).catch(() => null)
      if (c?.telephone) {
        const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
        const suite =
          acces.etat === 'ouvert' || acces.etat === 'deja'
            ? `Votre accès est ouvert.\n▶️ Commencez ici : ${baseUrl}/formations/${acces.formationSlug}/suivre`
            : acces.etat === 'sans_compte' && c.slug && c.email
              ? `Pour ouvrir votre accès, connectez-vous (ou créez votre compte) avec l'adresse ${c.email}, puis ouvrez ${baseUrl}/concours/${c.slug} : votre préparation s'y débloque.`
              : acces.etat === 'sans_compte'
                ? 'Répondez-nous ici avec l’adresse e-mail de votre compte Studia Academy : nous ouvrons votre accès.'
                : 'Nous vous écrivons ici pour la démarrer.'
        await sendWhatsApp(
          c.telephone,
          `✅ Paiement reçu, merci ${c.nom} !\nVotre préparation *${c.intitule}* est confirmée. ${suite}\nNous vous enverrons aussi la liste des pièces à réunir.\n— Studia Academy`,
        )
      }
      revalidatePath('/admin/concours')
      return
    }
    if (ligne.cible_type === 'formation_enrollment') {
      const { phone, formation } = await formationDe(admin, ligne)
      if (phone && formation) {
        const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
        await sendWhatsApp(
          phone,
          `🎉 Paiement confirmé, accès ouvert !\nVotre formation *${formation.titre}* est disponible.\n▶️ Commencez ici : ${baseUrl}/formations/${formation.slug}/suivre\n— Studia Academy`,
        )
      }
      revalidatePath('/admin/formations/inscriptions')
      if (formation) revalidatePath(`/formations/en-ligne/${formation.slug}`)
      return
    }

    const { data: resa } = await admin
      .from('presentiel_reservations')
      .select('phone, prenom, session_id')
      .eq('id', ligne.cible_id)
      .maybeSingle()
    if (!resa) return
    const { data: evenement } = await admin
      .from('presentiel_sessions')
      .select('titre, date_debut, lieu, ville')
      .eq('id', resa.session_id)
      .maybeSingle()
    if (resa.phone && evenement) {
      const ou = (evenement.lieu as string | null) || (evenement.ville as string | null) || 'Libreville'
      await sendWhatsApp(
        resa.phone as string,
        `✅ Bonjour ${resa.prenom}, votre paiement est reçu et votre place est confirmée pour *${evenement.titre}*.\n📅 ${dateEvenement(evenement.date_debut as string)}\n📍 ${ou}\nÀ très vite !\n— Studia Academy`,
      )
    }
    revalidatePath('/admin/evenements')
    revalidatePath('/formations/presentiel')
  } catch {
    // L'accès est ouvert même si le message ou le rafraîchissement échoue.
    console.error(`[paiement] notification impossible pour ${ligne.id}`)
  }
}

/** Dépôt des paiements d'inscription (table paiements_mobile_money). */
export const depotInscriptions: Depot<CibleLigne> = {
  table: 'paiements_mobile_money',
  colonnes: `${COLONNES_LIGNE}, cible_type, cible_id`,
  rpc: 'confirmer_paiement_mobile_money',
  journal: 'paiement',
  async montantAttendu(admin, ligne) {
    if (ligne.cible_type === 'cadeau') {
      const { data } = await admin.from('cadeaux').select('montant').eq('id', ligne.cible_id).maybeSingle()
      return typeof data?.montant === 'number' ? data.montant : null
    }
    const { data } = await admin.from(TABLES[ligne.cible_type]).select('payment_amount_fcfa').eq('id', ligne.cible_id).maybeSingle()
    return typeof data?.payment_amount_fcfa === 'number' ? data.payment_amount_fcfa : null
  },
  async apresConfirmation(admin, ligne) {
    if (ligne.cible_type === 'cadeau') {
      await envoyerCadeau(admin, ligne.cible_id)
      return
    }
    await notifier(admin, ligne)
    // Préparation ou concours payé : le groupe marketing est prévenu (sans jamais lever).
    await annoncerPaiementConcours(admin, ligne)
  },
  async apresEchec(admin, ligne) {
    // WHY: un cadeau dont le paiement n'aboutit pas est annulé et rend ses
    // places ; l'acheteur recommence une commande. La fonction SQL ne fait
    // rien si le cadeau est déjà payé ou annulé.
    if (ligne.cible_type !== 'cadeau') return
    const { error } = await admin.rpc('annuler_cadeau', { p_cadeau_id: ligne.cible_id })
    if (error) console.error(`[cadeaux] annulation impossible: ${error.code ?? ''}`)
  },
  async retour(admin, ligne) {
    if (ligne.cible_type === 'cadeau') {
      const { data } = await admin.from('cadeaux').select('cible_type, formation_id, session_id').eq('id', ligne.cible_id).maybeSingle()
      const cible = data
        ? await lireCible(admin, data as { cible_type: 'formation' | 'evenement'; formation_id: string | null; session_id: string | null })
        : null
      return cible?.chemin ?? '/formations'
    }
    if (ligne.cible_type === 'presentiel_reservation') return '/formations/presentiel'
    if (ligne.cible_type === 'concours_inscription') {
      const c = await concoursDe(admin, ligne)
      return c?.slug ? `/concours/${c.slug}` : '/concours'
    }
    const { formation } = await formationDe(admin, ligne)
    return formation ? `/formations/en-ligne/${formation.slug}` : '/formations'
  },
}

export interface StartTargetPaymentInput {
  cibleType: CibleType
  cibleId: string
  /** Montant lu en base par la route (jamais celui du formulaire). */
  montant: number
  description: string
  /** Numéro du client, tous formats (il saisit de toute façon le sien sur la page de paiement). */
  payerPhone?: string | null
  payerName: string
  payerEmail?: string | null
  userId?: string | null
}

/**
 * Lance (ou rouvre) le paiement d'une inscription : ligne en base, inscription
 * au portail et facture. Le client est ensuite envoyé sur `cheminPortail(reference)`.
 *
 * @example
 * await startTargetPayment({ cibleType: 'formation_enrollment', cibleId, montant: 25000,
 *   description: 'Formation Excel', payerPhone: '+241 77 12 34 56', payerName: 'Jean Client' })
 */
export async function startTargetPayment(input: StartTargetPaymentInput): Promise<LancementResult> {
  return lancerLigne(createAdminClient(), depotInscriptions, {
    cible: { cible_type: input.cibleType, cible_id: input.cibleId },
    montant: input.montant,
    description: input.description,
    payeur: { telephone: input.payerPhone, nom: input.payerName, email: input.payerEmail, userId: input.userId },
  })
}

/**
 * Réconciliation planifiée des paiements d'inscription.
 * Le verrou contre les exécutions simultanées est pris par la route appelante.
 */
export async function reconcileTargetPayments(): Promise<ReconcileReport> {
  return reconcilierDepot(createAdminClient(), depotInscriptions, RECONCILE_BUDGET_MS)
}
