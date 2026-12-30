'use server'

import { z } from 'zod'
import { acknowledgeSiteRequest } from '@/lib/inbox/site-request'
import { consumeRateLimit, currentClientIp, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { formatNumber } from '@/lib/utils'
import { cheminPortail, isPaiementIntegreDisponible } from '@/lib/ebilling/client'
import { startTargetPayment } from '@/lib/ebilling/paiement-cible'
import { createClient } from '@/lib/supabase/server'
import { choisirFormationPrepa, dureesPrepa, lirePrepasConcours } from './preparation'
import { lireAvecOffre } from './service'
import {
  aujourdhuiLibreville,
  type Besoin,
  categorieDe,
  DemandeSchema,
  formuleDeGrille,
  formuleRetenue,
  inscriptionSeule,
  type Formule,
  libelleBesoin,
  PARCOURS,
  parcoursConseille,
  prixDemande,
  statutAffiche,
  type Concours,
  selectionParEntretien,
} from './regles'

/**
 * Demande publique d'une fiche concours : préparation en ligne et/ou aide à l'inscription.
 * Enregistrée en base (onglet admin Concours) puis accusée sur WhatsApp (conversation /messagerie).
 */

export interface ResultatDemande {
  success: boolean
  acknowledged?: boolean
  error?: string
  /** Montant à payer (FCFA TTC), recalculé ici. */
  montant?: number | null
  /** Page du portail de paiement Mobile Money, quand le paiement en ligne est disponible. */
  lienPaiement?: string | null
}

const Schema = DemandeSchema.extend({
  telephone: z
    .string()
    .transform((v) => normalizePhone(v))
    .refine(isValidPhone, 'Numéro WhatsApp invalide'),
})

export async function demanderPreparation(input: z.input<typeof Schema>): Promise<ResultatDemande> {
  const p = Schema.safeParse(input)
  if (!p.success) return { success: false, error: p.error.issues[0]?.message ?? 'Formulaire invalide' }
  if (!(await consumeRateLimit(`site:ip:${await currentClientIp()}`, RATE_LIMITS.siteRequestPerIp))) {
    return { success: false, error: 'Trop de demandes. Réessayez plus tard.' }
  }
  let d = p.data
  const admin = createAdminClient()
  const { data: c } = await lireAvecOffre((offre) =>
    admin
      .from('concours')
      .select(`id, slug, intitule, famille, statut, date_limite, date_epreuve, prepa_prix_fcfa${offre}`)
      .eq('id', d.concours_id)
      .eq('publie', true)
      .maybeSingle(),
  )
  if (!c) return { success: false, error: 'Concours introuvable.' }
  const concours = c as unknown as Pick<
    Concours,
    'id' | 'slug' | 'intitule' | 'famille' | 'statut' | 'date_limite' | 'date_epreuve' | 'prepa_prix_fcfa' | 'offre'
  >
  if (inscriptionSeule(concours)) {
    // WHY: inscriptions closes = plus rien à déposer ; ne pas encaisser une aide impossible à rendre.
    if (statutAffiche(concours, aujourdhuiLibreville()) === 'clos') return { success: false, error: 'Les inscriptions sont closes.' }
    // Pas de préparation sur cette fiche, quoi que demande le navigateur.
    d = { ...d, besoin: 'inscription', formule: undefined }
  }
  const categorie = categorieDe(concours.famille)
  const prepas = d.besoin === 'inscription' ? [] : await lirePrepasConcours(admin, concours.id)
  // WHY: le prix vient de la fiche et de la formule choisie, jamais du navigateur.
  const parcours = formuleRetenue(
    d.formule,
    parcoursConseille({ ...concours, durees_prepa: dureesPrepa(prepas) }, aujourdhuiLibreville()),
  )
  const prix = prixDemande(concours.prepa_prix_fcfa, parcours, d.besoin, categorie)

  // Compte connecté et formation de la formule : le paiement ouvrira l'accès tout seul.
  let user: { id: string; email?: string | null } | null = null
  try {
    user = (await (await createClient()).auth.getUser()).data.user
  } catch {
    user = null
  }
  const formation =
    d.besoin === 'inscription'
      ? null
      : choisirFormationPrepa(prepas, formuleDeGrille(parcours) as Formule)
  const liaison = {
    ...(user ? { user_id: user.id } : {}),
    ...(formation ? { formation_id: formation.id } : {}),
  }

  const ligne = {
    concours_id: concours.id,
    nom: d.nom,
    telephone: d.telephone,
    email: d.email || user?.email?.toLowerCase() || null,
    pays: d.pays || null,
    niveau: d.niveau || null,
    besoin: d.besoin,
    parcours,
    prix_fcfa: prix,
    payment_amount_fcfa: prix,
    message: d.message || null,
  }
  let { data: inscription, error } = await admin
    .from('concours_inscriptions')
    .insert({ ...ligne, ...liaison })
    .select('id')
    .single()
  // WHY: avant la migration concours_acces_prepa, les colonnes de liaison manquent :
  // la demande s'enregistre quand même, l'accès s'ouvrira à la main.
  if (error && Object.keys(liaison).length > 0) {
    ;({ data: inscription, error } = await admin.from('concours_inscriptions').insert(ligne).select('id').single())
  }
  if (error || !inscription) return { success: false, error: 'Envoi impossible. Écrivez-nous sur WhatsApp.' }

  const ack = await acknowledgeSiteRequest(d.telephone, {
    kind: 'concours',
    name: d.nom,
    title: concours.intitule,
    details: [
      `Besoin : ${libelleBesoin(d.besoin, categorie)}`,
      d.besoin === 'inscription'
        ? null
        : selectionParEntretien(categorie)
          ? 'Préparation entretiens + tests techniques'
          : PARCOURS[parcours].titre,
      prix !== null ? `${formatNumber(prix)} FCFA TTC` : null,
      d.niveau,
      d.pays,
      d.message,
    ]
      .filter(Boolean)
      .join(' — '),
    page: `/concours/${concours.slug}`,
  })
  const lienPaiement = prix ? await lancerPaiement(inscription.id as string, prix, concours.intitule, d) : null
  return { success: true, acknowledged: ack.sent, montant: prix, lienPaiement }
}

/**
 * Lance le paiement Mobile Money de la demande. Renvoie la page où envoyer le
 * candidat, ou null : la demande reste enregistrée et l'équipe envoie le lien
 * de paiement sur WhatsApp.
 */
async function lancerPaiement(
  inscriptionId: string,
  montant: number,
  intitule: string,
  d: { nom: string; telephone: string; email?: string; besoin: Besoin },
): Promise<string | null> {
  if (!isPaiementIntegreDisponible()) return null
  const paiement = await startTargetPayment({
    cibleType: 'concours_inscription',
    cibleId: inscriptionId,
    montant,
    description: `${d.besoin === 'inscription' ? 'Aide à l’inscription' : 'Préparation'} : ${intitule}`.slice(0, 120),
    payerPhone: d.telephone,
    payerName: d.nom,
    payerEmail: d.email || null,
  }).catch(() => null)
  if (!paiement?.ok) return null
  await createAdminClient()
    .from('concours_inscriptions')
    .update({ paiement_statut: 'en_attente' })
    .eq('id', inscriptionId)
    .eq('paiement_statut', 'non_demande')
  if (paiement.statut === 'pending') return cheminPortail(paiement.reference)
  return `/paiement/verification?ref=${paiement.reference}`
}
