'use server'

import { z } from 'zod'
import { acknowledgeSiteRequest } from '@/lib/inbox/site-request'
import { consumeRateLimit, currentClientIp, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { formatNumber } from '@/lib/utils'
import {
  aujourdhuiLibreville,
  categorieDe,
  DemandeSchema,
  libelleBesoin,
  PARCOURS,
  parcoursConseille,
  prixDemande,
  type Concours,
} from './regles'

/**
 * Demande publique d'une fiche concours : préparation en ligne et/ou aide à l'inscription.
 * Enregistrée en base (onglet admin Concours) puis accusée sur WhatsApp (conversation /messagerie).
 */

export interface ResultatDemande {
  success: boolean
  acknowledged?: boolean
  error?: string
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
  const d = p.data
  const admin = createAdminClient()
  const { data: c } = await admin
    .from('concours')
    .select('id, slug, intitule, famille, statut, date_limite, date_epreuve, prepa_prix_fcfa')
    .eq('id', d.concours_id)
    .eq('publie', true)
    .maybeSingle()
  if (!c) return { success: false, error: 'Concours introuvable.' }
  const concours = c as Pick<
    Concours,
    'id' | 'slug' | 'intitule' | 'famille' | 'statut' | 'date_limite' | 'date_epreuve' | 'prepa_prix_fcfa'
  >
  const parcours = parcoursConseille(concours, aujourdhuiLibreville())
  const categorie = categorieDe(concours.famille)
  const prix = prixDemande(concours.prepa_prix_fcfa, parcours, d.besoin, categorie)

  const { error } = await admin.from('concours_inscriptions').insert({
    concours_id: concours.id,
    nom: d.nom,
    telephone: d.telephone,
    email: d.email || null,
    pays: d.pays || null,
    niveau: d.niveau || null,
    besoin: d.besoin,
    parcours,
    prix_fcfa: prix,
    message: d.message || null,
  })
  if (error) return { success: false, error: 'Envoi impossible. Écrivez-nous sur WhatsApp.' }

  const ack = await acknowledgeSiteRequest(d.telephone, {
    kind: 'concours',
    name: d.nom,
    title: concours.intitule,
    details: [
      `Besoin : ${libelleBesoin(d.besoin, categorie)}`,
      d.besoin === 'inscription' ? null : categorie === 'recrutement' ? 'Préparation entretiens + tests techniques' : PARCOURS[parcours].titre,
      prix !== null ? `${formatNumber(prix)} FCFA TTC` : null,
      d.niveau,
      d.pays,
      d.message,
    ]
      .filter(Boolean)
      .join(' — '),
    page: `/concours/${concours.slug}`,
  })
  return { success: true, acknowledged: ack.sent }
}
