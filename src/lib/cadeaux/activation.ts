// ============================================
// Offrir une formation — lecture et activation d'un cadeau (serveur uniquement)
// ============================================
// Client service_role (createAdminClient) : les tables de cadeaux n'ont aucune
// règle d'accès client. Le seul secret du bénéficiaire est le jeton de son lien.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { aAcces } from '@/lib/formations/acces-regles'
import { estErreurComplet, MESSAGE_COMPLET } from '@/lib/formations/places'
import { aujourdhuiLibreville } from '@/lib/formateur/sessions'
import { lireCible, type CadeauComplet, type CibleCadeau } from './envoi'
import { empreinteJeton } from './jeton'
import { etatLien, nettoyerSaisiePlace, type EtatLien, type StatutBeneficiaire } from './regles'

type Admin = ReturnType<typeof createAdminClient>

export interface CadeauPourBeneficiaire {
  etat: EtatLien
  type: 'formation' | 'evenement'
  prenom: string
  nom: string
  phone: string | null
  acheteur: string
  message: string | null
  titre: string
  /** Événement : « date, lieu ». */
  rappel: string | null
  /** Où aller une fois le cadeau activé. */
  suite: string
  /** L'acheteur a laissé une adresse e-mail : il recevra le bilan hebdomadaire (jamais l'adresse elle-même). */
  bilanPrevu: boolean
}

export type ResultatActivation = { ok: true; suite: string } | { ok: false; error: string }

const DEJA_ACTIVE = 'Ce cadeau a déjà été activé.'
const LIEN_INVALIDE = 'Ce lien n’est plus valable.'
const ECHEC = 'Activation impossible pour le moment. Réessayez.'
const DEJA_ACCES = 'Vous avez déjà accès à cette formation. Écrivez-nous pour offrir ce cadeau à quelqu’un d’autre.'
const SUITE_EVENEMENT = '/formations/presentiel'

interface LigneBeneficiaire {
  id: string
  prenom: string
  nom: string
  email: string | null
  phone: string | null
  statut: StatutBeneficiaire
}

interface Lien {
  beneficiaire: LigneBeneficiaire
  cadeau: CadeauComplet
  cible: CibleCadeau
  etat: EtatLien
}

/** Lien d'un jeton : bénéficiaire, cadeau, cible et état aujourd'hui. Null si l'un manque ou si le jeton est mal formé. */
async function chargerLien(admin: Admin, jeton: string): Promise<Lien | null> {
  const empreinte = typeof jeton === 'string' ? empreinteJeton(jeton) : null
  if (!empreinte) return null
  const { data: ligne } = await admin
    .from('cadeaux_beneficiaires')
    .select('id, cadeau_id, prenom, nom, email, phone, statut')
    .eq('jeton_hash', empreinte)
    .maybeSingle()
  if (!ligne) return null
  const { data: cadeauBrut } = await admin.from('cadeaux').select('*').eq('id', ligne.cadeau_id as string).maybeSingle()
  const cadeau = cadeauBrut as unknown as CadeauComplet | null
  if (!cadeau) return null
  const cible = await lireCible(admin, cadeau)
  if (!cible) return null
  const beneficiaire = ligne as unknown as LigneBeneficiaire
  const etat = etatLien(
    { statut: beneficiaire.statut, cadeauStatut: cadeau.statut, dateEvenement: cible.dateDebut },
    aujourdhuiLibreville(),
  )
  return { beneficiaire, cadeau, cible, etat }
}

/**
 * Ce que la page du bénéficiaire peut afficher pour un lien. Null (page
 * « introuvable ») si le jeton est mal formé, inconnu ou désactivé : un lien
 * désactivé ne dit rien de ce qu'il était. Ne rend ni e-mail, ni coordonnées
 * de l'acheteur, ni identifiant. Ne lève pas sur une entrée invalide.
 *
 * @example
 * const cadeau = await lireCadeauParJeton(params.jeton)
 * if (!cadeau) notFound()
 */
export async function lireCadeauParJeton(jeton: string): Promise<CadeauPourBeneficiaire | null> {
  const lien = await chargerLien(createAdminClient(), jeton)
  if (!lien || lien.etat === 'indisponible') return null
  const { beneficiaire: b, cadeau, cible } = lien
  return {
    etat: lien.etat,
    type: cadeau.cible_type,
    prenom: b.prenom,
    nom: b.nom,
    phone: b.phone,
    acheteur: cadeau.acheteur_nom,
    message: cadeau.message,
    titre: cible.titre,
    rappel: cible.rappel,
    suite: cadeau.cible_type === 'formation' ? `/formations/${cible.slug}/suivre` : SUITE_EVENEMENT,
    bilanPrevu: Boolean(cadeau.acheteur_email),
  }
}

/** Pourquoi un lien non activable est refusé. */
function motifRefus(etat: EtatLien): string {
  return etat === 'deja_active' ? DEJA_ACTIVE : LIEN_INVALIDE
}

/**
 * Réclame le lien : une seule mise à jour conditionnelle, donc une seule
 * activation même si deux requêtes arrivent ensemble.
 * Retourne 'ok', 'perdu' (déjà réclamé par un autre) ou 'erreur'.
 */
async function reclamer(admin: Admin, beneficiaireId: string, activePar: string | null): Promise<'ok' | 'perdu' | 'erreur'> {
  const { data, error } = await admin
    .from('cadeaux_beneficiaires')
    .update({ statut: 'active', active_le: new Date().toISOString(), active_par: activePar })
    .eq('id', beneficiaireId)
    .eq('statut', 'envoye')
    .select('id')
  if (error) {
    console.error(`[cadeaux] réclamation du lien: ${error.code ?? ''}`)
    return 'erreur'
  }
  return data && data.length > 0 ? 'ok' : 'perdu'
}

/** Rend le lien à son bénéficiaire (l'accès n'a pas pu être créé). */
async function rendreLien(admin: Admin, beneficiaireId: string): Promise<void> {
  const { error } = await admin
    .from('cadeaux_beneficiaires')
    .update({ statut: 'envoye', active_le: null, active_par: null })
    .eq('id', beneficiaireId)
    .eq('statut', 'active')
  if (error) console.error(`[cadeaux] lien non rendu: ${error.code ?? ''}`)
}

/**
 * Active un cadeau « formation en ligne » pour le compte connecté : ouvre
 * l'accès (inscription `active`). Un lien ne sert qu'une fois.
 *
 * @example
 * const r = await activerCadeauFormation(jeton, user.id)
 * if (r.ok) redirect(r.suite)
 */
export async function activerCadeauFormation(jeton: string, userId: string): Promise<ResultatActivation> {
  const admin = createAdminClient()
  const lien = await chargerLien(admin, jeton)
  if (!lien) return { ok: false, error: LIEN_INVALIDE }
  const { beneficiaire: b, cadeau, cible } = lien
  if (lien.etat !== 'activable' || cadeau.cible_type !== 'formation' || !cadeau.formation_id) {
    return { ok: false, error: motifRefus(lien.etat) }
  }

  // Contrôle AVANT la réclamation : refuser ici ne consomme pas le cadeau.
  const { data: existante } = await admin
    .from('formation_enrollments')
    .select('id, status, phone')
    .eq('formation_id', cadeau.formation_id)
    .eq('user_id', userId)
    .maybeSingle()
  if (aAcces(existante?.status as string | undefined)) return { ok: false, error: DEJA_ACCES }

  // WHY: la mise à jour conditionnelle (`statut = 'envoye'`) rend le lien à
  // usage unique — deux activations simultanées ne passent pas toutes les
  // deux. Elle précède la création de l'accès : si celle-ci échoue, le lien
  // est rendu (ci-dessous) ; l'inverse laisserait deux accès pour un lien.
  const reclame = await reclamer(admin, b.id, userId)
  if (reclame === 'perdu') return { ok: false, error: DEJA_ACTIVE }
  if (reclame === 'erreur') return { ok: false, error: ECHEC }

  const maintenant = new Date().toISOString()
  const { data: inscription, error } = await admin
    .from('formation_enrollments')
    .upsert(
      {
        formation_id: cadeau.formation_id,
        user_id: userId,
        status: 'active',
        phone: b.phone ?? (existante?.phone as string | null | undefined) ?? null,
        payment_method: 'mobile_money',
        payment_amount_fcfa: cadeau.prix_unitaire,
        payment_reference: null,
        payment_proof_path: null,
        admin_note: `Offert par ${cadeau.acheteur_nom}`,
        granted_at: maintenant,
        granted_by: null,
        requested_at: maintenant,
      },
      { onConflict: 'formation_id,user_id' },
    )
    .select('id')
    .single()
  if (error || !inscription) {
    await rendreLien(admin, b.id)
    if (error && estErreurComplet(error.message)) return { ok: false, error: MESSAGE_COMPLET }
    console.error(`[cadeaux] accès non ouvert: ${error?.code ?? ''}`)
    return { ok: false, error: ECHEC }
  }

  const { error: erreurLiaison } = await admin
    .from('cadeaux_beneficiaires')
    .update({ enrollment_id: inscription.id as string })
    .eq('id', b.id)
  if (erreurLiaison) console.error(`[cadeaux] inscription non liée: ${erreurLiaison.code ?? ''}`)

  revalidatePath(cible.chemin)
  revalidatePath('/admin/formations/inscriptions')
  return { ok: true, suite: `/formations/${cible.slug}/suivre` }
}

/**
 * Active un cadeau « événement » : crée la réservation, déjà confirmée et
 * payée. La place a été retenue à la commande : `reserve_presentiel_seat`
 * n'est pas appelée ici. Un lien ne sert qu'une fois.
 *
 * @example
 * const r = await activerCadeauEvenement(jeton, { prenom: 'Awa', nom: 'Ndong', phone: '077123456' })
 */
export async function activerCadeauEvenement(
  jeton: string,
  saisie: { prenom: string; nom: string; phone: string },
): Promise<ResultatActivation> {
  const admin = createAdminClient()
  const lien = await chargerLien(admin, jeton)
  if (!lien) return { ok: false, error: LIEN_INVALIDE }
  const { beneficiaire: b, cadeau } = lien
  if (lien.etat !== 'activable' || cadeau.cible_type !== 'evenement' || !cadeau.session_id) {
    return { ok: false, error: motifRefus(lien.etat) }
  }

  const propre = nettoyerSaisiePlace(saisie)
  if (!propre.ok) return { ok: false, error: propre.error }

  // Contrôle AVANT la réclamation : même règle que la réservation ordinaire.
  const { data: existantes } = await admin
    .from('presentiel_reservations')
    .select('id, status')
    .eq('session_id', cadeau.session_id)
    .eq('phone', propre.phone)
  if ((existantes ?? []).some((r) => r.status !== 'cancelled')) {
    return { ok: false, error: 'Ce numéro a déjà une réservation pour cet événement.' }
  }

  // WHY: même principe que l'activation en ligne — la réclamation conditionnelle
  // précède la création de la réservation, et le lien est rendu si elle échoue.
  const reclame = await reclamer(admin, b.id, null)
  if (reclame === 'perdu') return { ok: false, error: DEJA_ACTIVE }
  if (reclame === 'erreur') return { ok: false, error: ECHEC }

  const { data: reservation, error } = await admin
    .from('presentiel_reservations')
    .insert({
      session_id: cadeau.session_id,
      user_id: null,
      prenom: propre.prenom,
      nom: propre.nom,
      email: b.email,
      phone: propre.phone,
      status: 'confirmed',
      payment_method: 'mobile_money',
      payment_amount_fcfa: cadeau.prix_unitaire,
      decided_at: new Date().toISOString(),
    })
    .select('id')
    .single()
  if (error || !reservation) {
    await rendreLien(admin, b.id)
    console.error(`[cadeaux] réservation non créée: ${error?.code ?? ''}`)
    return { ok: false, error: ECHEC }
  }

  const { error: erreurLiaison } = await admin
    .from('cadeaux_beneficiaires')
    .update({ reservation_id: reservation.id as string, prenom: propre.prenom, nom: propre.nom, phone: propre.phone })
    .eq('id', b.id)
  if (erreurLiaison) console.error(`[cadeaux] réservation non liée: ${erreurLiaison.code ?? ''}`)

  revalidatePath('/admin/evenements')
  return { ok: true, suite: SUITE_EVENEMENT }
}
