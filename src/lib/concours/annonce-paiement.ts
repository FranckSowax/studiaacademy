// ============================================
// Annonce d'une préparation ou d'un concours payé dans le groupe marketing
// ============================================
// Demande de Franck (29/12/2026) : à chaque paiement confirmé, un message part
// dans le groupe WhatsApp « Marketing Studia Academy »
// (MARKETING_VALIDATION_WHATSAPP). Serveur uniquement.

import type { createAdminClient } from '@/lib/supabase/admin'
import { validationChatId } from '@/lib/marketing/agent'
import { formatNumber } from '@/lib/utils'
import { WahaSendError, sendTextToChat } from '@/lib/whatsapp'
import { PARCOURS, categorieDe, libelleBesoin, type Besoin, type Famille, type Parcours, selectionParEntretien } from './regles'

type Admin = ReturnType<typeof createAdminClient>

export interface PaiementAnnonce {
  /** « formation_enrollment » : préparation achetée depuis le catalogue des formations. */
  cible_type: string
  cible_id: string
  montant: number
}

export interface Annonce {
  intitule: string
  /** Formule ou aide choisie, si elle est connue. */
  formule: string | null
  montant: number
}

/** Texte du message. Aucune donnée du candidat : le groupe n'en a pas besoin. */
export function messagePaiement(a: Annonce): string {
  return [
    '🎉 *Nouveau paiement confirmé*',
    `📚 ${a.intitule}`,
    a.formule ? `🎯 ${a.formule}` : null,
    `💰 ${formatNumber(a.montant)} FCFA`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Ce qu'il faut annoncer, ou null si le paiement ne concerne pas une préparation. */
async function lireAnnonce(admin: Admin, p: PaiementAnnonce): Promise<Annonce | null> {
  if (p.cible_type === 'concours_inscription') {
    const { data, error } = await admin
      .from('concours_inscriptions')
      .select('besoin, parcours, concours(intitule, famille)')
      .eq('id', p.cible_id)
      .maybeSingle()
    if (error) throw new Error(`lecture ${error.code ?? ''}`)
    const concours = (data?.concours ?? null) as unknown as { intitule: string; famille: Famille } | null
    if (!data || !concours) return null
    const besoin = data.besoin as Besoin
    const categorie = categorieDe(concours.famille)
    // WHY: les formules Standard / Intensif / Commando n'existent pas pour un recrutement.
    const parcours = besoin !== 'inscription' && !selectionParEntretien(categorie) ? PARCOURS[data.parcours as Parcours]?.titre : null
    const aide = besoin === 'les_deux' ? 'Préparation et aide à l’inscription' : libelleBesoin(besoin, categorie)
    return { intitule: concours.intitule, formule: [aide, parcours].filter(Boolean).join(' · '), montant: p.montant }
  }
  if (p.cible_type === 'formation_enrollment') {
    const { data, error } = await admin
      .from('formation_enrollments')
      .select('formations(titre, type_formation)')
      .eq('id', p.cible_id)
      .maybeSingle()
    if (error) throw new Error(`lecture ${error.code ?? ''}`)
    const formation = (data?.formations ?? null) as unknown as { titre: string; type_formation: string } | null
    if (formation?.type_formation !== 'preparation_concours') return null
    return { intitule: formation.titre, formule: null, montant: p.montant }
  }
  return null
}

/**
 * Annonce le paiement dans le groupe. Ne lève jamais : l'accès du candidat ne
 * dépend pas de ce message. À appeler une seule fois, après la confirmation.
 *
 * WHY: un second essai seulement si WhatsApp a répondu par un refus. Sans
 * réponse, le message a pu partir : réessayer ferait un doublon.
 */
export async function annoncerPaiementConcours(admin: Admin, p: PaiementAnnonce, pauseMs = 2_000): Promise<boolean> {
  try {
    const annonce = await lireAnnonce(admin, p)
    if (!annonce) return false
    const groupe = validationChatId()
    // WHY: la variable accepte aussi un numéro ; une annonce ne part que dans un groupe.
    if (!groupe?.endsWith('@g.us')) {
      console.warn('[annonce-paiement] groupe marketing non configuré')
      return false
    }
    const texte = messagePaiement(annonce)
    try {
      await sendTextToChat(groupe, texte)
    } catch (e) {
      if (!(e instanceof WahaSendError) || e.status === null) throw e
      await new Promise((ok) => setTimeout(ok, pauseMs))
      await sendTextToChat(groupe, texte)
    }
    return true
  } catch (e) {
    console.error(`[annonce-paiement] ${p.cible_id} : ${e instanceof Error ? e.message : 'erreur interne'}`)
    return false
  }
}
