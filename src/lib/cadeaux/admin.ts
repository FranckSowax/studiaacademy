// ============================================
// Page admin Cadeaux — lecture (serveur uniquement)
// ============================================
// Lecture par le client service_role : l'appelant doit avoir vérifié le rôle
// admin (`requireAdmin()`). Aucun jeton, aucune empreinte n'est lue.

import { createAdminClient } from '@/lib/supabase/admin'
import { lireCible, type CadeauComplet } from './envoi'
import type { StatutBeneficiaire, StatutCadeau } from './regles'

export interface BeneficiaireAdmin {
  id: string
  prenom: string
  nom: string
  email: string | null
  phone: string | null
  statut: StatutBeneficiaire
  /** true : parti, false : non parti, null : canal non utilisé ou pas encore tenté. */
  emailEnvoye: boolean | null
  whatsappEnvoye: boolean | null
  envoyeLe: string | null
  activeLe: string | null
}

export interface CadeauAdmin {
  id: string
  titre: string
  acheteurNom: string
  acheteurPhone: string
  acheteurEmail: string | null
  nbBeneficiaires: number
  montant: number
  statut: StatutCadeau
  creeLe: string
  beneficiaires: BeneficiaireAdmin[]
}

const LIMITE_CADEAUX = 200
// WHY: PostgREST plafonne une réponse (1 000 lignes par défaut) ; 50 cadeaux
// de 10 bénéficiaires au plus tiennent largement dessous.
const LOT_CADEAUX = 50

type Admin = ReturnType<typeof createAdminClient>

interface LigneBeneficiaire {
  id: string
  cadeau_id: string
  prenom: string
  nom: string
  email: string | null
  phone: string | null
  statut: StatutBeneficiaire
  email_envoye: boolean | null
  whatsapp_envoye: boolean | null
  envoye_le: string | null
  active_le: string | null
}

async function lireBeneficiaires(admin: Admin, ids: string[]): Promise<LigneBeneficiaire[]> {
  const lots: string[][] = []
  for (let i = 0; i < ids.length; i += LOT_CADEAUX) lots.push(ids.slice(i, i + LOT_CADEAUX))
  const reponses = await Promise.all(
    lots.map((lot) =>
      admin
        .from('cadeaux_beneficiaires')
        .select('id, cadeau_id, prenom, nom, email, phone, statut, email_envoye, whatsapp_envoye, envoye_le, active_le')
        .in('cadeau_id', lot)
        .order('created_at', { ascending: true }),
    ),
  )
  return reponses.flatMap((r) => (r.data ?? []) as unknown as LigneBeneficiaire[])
}

/**
 * Les 200 cadeaux les plus récents, payés ou en attente de paiement, avec leurs
 * bénéficiaires. L'appelant doit avoir vérifié le rôle admin.
 *
 * @example
 * await requireAdmin()
 * const cadeaux = await lireCadeaux()
 */
export async function lireCadeaux(): Promise<CadeauAdmin[]> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('cadeaux')
    .select('id, cible_type, formation_id, session_id, acheteur_nom, acheteur_phone, acheteur_email, nb_beneficiaires, montant, statut, created_at')
    .in('statut', ['paye', 'en_attente_paiement'])
    .order('created_at', { ascending: false })
    .limit(LIMITE_CADEAUX)
  const cadeaux = (data ?? []) as unknown as (Pick<
    CadeauComplet,
    'id' | 'cible_type' | 'formation_id' | 'session_id' | 'acheteur_nom' | 'acheteur_phone' | 'acheteur_email' | 'nb_beneficiaires' | 'montant' | 'statut'
  > & { created_at: string })[]
  if (cadeaux.length === 0) return []

  const lignes = await lireBeneficiaires(
    admin,
    cadeaux.map((c) => c.id),
  )
  const parCadeau = new Map<string, BeneficiaireAdmin[]>()
  for (const l of lignes) {
    const liste = parCadeau.get(l.cadeau_id) ?? []
    liste.push({
      id: l.id,
      prenom: l.prenom,
      nom: l.nom,
      email: l.email,
      phone: l.phone,
      statut: l.statut,
      emailEnvoye: l.email_envoye,
      whatsappEnvoye: l.whatsapp_envoye,
      envoyeLe: l.envoye_le,
      activeLe: l.active_le,
    })
    parCadeau.set(l.cadeau_id, liste)
  }

  // Un titre par cible, pas un par cadeau.
  const titres = new Map<string, Promise<string>>()
  const titreDe = (c: (typeof cadeaux)[number]) => {
    const cle = `${c.cible_type}:${c.formation_id ?? c.session_id}`
    let titre = titres.get(cle)
    if (!titre) {
      titre = lireCible(admin, c).then((cible) => cible?.titre ?? 'Cible supprimée')
      titres.set(cle, titre)
    }
    return titre
  }

  return Promise.all(
    cadeaux.map(async (c) => ({
      id: c.id,
      titre: await titreDe(c),
      acheteurNom: c.acheteur_nom,
      acheteurPhone: c.acheteur_phone,
      acheteurEmail: c.acheteur_email,
      nbBeneficiaires: c.nb_beneficiaires,
      montant: c.montant,
      statut: c.statut,
      creeLe: c.created_at,
      beneficiaires: parCadeau.get(c.id) ?? [],
    })),
  )
}
