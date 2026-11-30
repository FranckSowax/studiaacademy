'use server'

// ============================================
// Actions admin sur les cadeaux
// ============================================
// Renvoyer les messages à un bénéficiaire, corriger ses coordonnées. Chaque
// action vérifie le rôle admin elle-même. Aucun jeton n'est renvoyé ni journalisé.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { envoyerLien, lireCible, type CadeauComplet } from './envoi'
import { BeneficiaireSchema, coordonneesDejaPrises, verifierBeneficiaire } from './regles'

export type ResultatCadeauAdmin = { ok: true; message: string } | { ok: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INTROUVABLE = 'Bénéficiaire introuvable.'
const DEJA_TRAITE = 'Ce cadeau est déjà activé ou annulé : rien à modifier.'

interface LigneBeneficiaire {
  id: string
  cadeau_id: string
  prenom: string
  nom: string
  email: string | null
  phone: string | null
  statut: 'en_attente' | 'envoye' | 'active' | 'annule'
}

async function lireBeneficiaire(id: string): Promise<LigneBeneficiaire | null> {
  const { data } = await createAdminClient()
    .from('cadeaux_beneficiaires')
    .select('id, cadeau_id, prenom, nom, email, phone, statut')
    .eq('id', id)
    .maybeSingle()
  return (data as unknown as LigneBeneficiaire | null) ?? null
}

/**
 * Renvoie ses messages à un bénéficiaire qui n'a pas activé son cadeau. Un
 * nouveau lien est tiré : l'ancien cesse de fonctionner.
 *
 * @example
 * const r = await renvoyerLien(beneficiaireId)
 * if (!r.ok) afficher(r.error)
 */
export async function renvoyerLien(beneficiaireId: string): Promise<ResultatCadeauAdmin> {
  await requireAdmin()
  if (typeof beneficiaireId !== 'string' || !UUID_RE.test(beneficiaireId)) return { ok: false, error: INTROUVABLE }

  const b = await lireBeneficiaire(beneficiaireId)
  if (!b) return { ok: false, error: INTROUVABLE }
  if (b.statut === 'active' || b.statut === 'annule') return { ok: false, error: DEJA_TRAITE }

  const admin = createAdminClient()
  const { data } = await admin.from('cadeaux').select('*').eq('id', b.cadeau_id).maybeSingle()
  const cadeau = data as unknown as CadeauComplet | null
  // WHY: un lien n'est jamais envoyé avant le paiement confirmé.
  if (!cadeau || cadeau.statut !== 'paye') return { ok: false, error: 'Ce cadeau n’est pas payé : rien n’est envoyé.' }
  const cible = await lireCible(admin, cadeau)
  if (!cible) return { ok: false, error: 'La formation ou l’événement offert est introuvable.' }

  const parti = await envoyerLien(admin, cadeau, cible, b)
  revalidatePath('/admin/cadeaux')
  return parti
    ? { ok: true, message: 'Messages renvoyés. L’ancien lien ne fonctionne plus.' }
    : { ok: false, error: 'Aucun message n’est parti : vérifiez les coordonnées.' }
}

/**
 * Corrige les coordonnées d'un bénéficiaire qui n'a pas activé son cadeau. Ne
 * renvoie rien : l'admin clique ensuite sur « Renvoyer ».
 *
 * @example
 * await corrigerBeneficiaire(id, { prenom: 'Awa', nom: 'Ndong', email: 'awa@exemple.ga' })
 */
export async function corrigerBeneficiaire(
  beneficiaireId: string,
  saisie: { prenom: string; nom: string; email?: string; phone?: string },
): Promise<ResultatCadeauAdmin> {
  await requireAdmin()
  if (typeof beneficiaireId !== 'string' || !UUID_RE.test(beneficiaireId)) return { ok: false, error: INTROUVABLE }

  // WHY: la saisie vient du navigateur, de type inconnu ; mêmes bornes que la commande.
  const lue = BeneficiaireSchema.safeParse(saisie)
  if (!lue.success) return { ok: false, error: 'Prénom et nom sont obligatoires (60 caractères au plus).' }
  const verifiee = verifierBeneficiaire(lue.data)
  if (!verifiee.ok) return { ok: false, error: verifiee.error }

  const b = await lireBeneficiaire(beneficiaireId)
  if (!b) return { ok: false, error: INTROUVABLE }
  if (b.statut === 'active' || b.statut === 'annule') return { ok: false, error: DEJA_TRAITE }

  const admin = createAdminClient()
  const { data: autres } = await admin
    .from('cadeaux_beneficiaires')
    .select('email, phone')
    .eq('cadeau_id', b.cadeau_id)
    .neq('id', b.id)
    .neq('statut', 'annule')
  if (coordonneesDejaPrises(verifiee.beneficiaire, (autres ?? []) as { email: string | null; phone: string | null }[])) {
    return { ok: false, error: 'Un autre bénéficiaire de ce cadeau a déjà ces coordonnées.' }
  }

  const { beneficiaire } = verifiee
  const { data: maj, error } = await admin
    .from('cadeaux_beneficiaires')
    .update({ prenom: beneficiaire.prenom, nom: beneficiaire.nom, email: beneficiaire.email, phone: beneficiaire.phone })
    .eq('id', b.id)
    // WHY: si le bénéficiaire a activé entre-temps, on ne touche à rien.
    .in('statut', ['en_attente', 'envoye'])
    .select('id')
  if (error) {
    console.error(`[cadeaux] correction impossible: ${error.code ?? ''}`)
    return { ok: false, error: 'Action impossible pour le moment. Réessayez.' }
  }
  if (!maj || maj.length === 0) return { ok: false, error: DEJA_TRAITE }

  revalidatePath('/admin/cadeaux')
  return { ok: true, message: 'Coordonnées corrigées. Cliquez sur « Renvoyer » pour envoyer le nouveau lien.' }
}
