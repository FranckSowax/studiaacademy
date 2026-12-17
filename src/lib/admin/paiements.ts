// ============================================
// Page admin Paiements — lecture des deux registres (serveur uniquement)
// ============================================
// paiements_mobile_money (inscriptions en ligne, réservations d'événement) et
// fia_paiements (Formations IA) sont ramenés à la forme commune
// `LignePaiementAdmin`. Lecture par le client service_role : l'appelant doit
// avoir vérifié le rôle admin.

import { createAdminClient } from '@/lib/supabase/admin'
import type { MobileMoneyMethod, PaymentStatus } from '@/lib/ebilling/rules'
import { lireCible, type CadeauComplet } from '@/lib/cadeaux/envoi'
import { statutAffiche, trierPaiements, type LignePaiementAdmin, type OriginePaiement } from './paiements-regles'

const COLONNES =
  'id, reference, montant, montant_paye, methode, statut, a_regulariser, notes, reference_psp, reponse_psp, date_confirmation, created_at'
/** Plafond de lignes lues par registre et par période. */
const LIMITE = 500
export const PERIODE_PAR_DEFAUT_JOURS = 30

interface LigneBrute {
  id: string
  reference: string
  montant: number
  montant_paye: number | null
  methode: MobileMoneyMethod | null
  statut: PaymentStatus
  a_regulariser: boolean
  notes: string | null
  reference_psp: string | null
  reponse_psp: Record<string, unknown> | null
  date_confirmation: string | null
  created_at: string
  cible_type?: 'formation_enrollment' | 'presentiel_reservation' | 'cadeau' | 'concours_inscription'
  cible_id?: string
  inscription_id?: string
}

interface Cible {
  personne: string
  email: string | null
  userId: string | null
  telephone: string | null
  objet: string
}

const INCONNUE: Cible = { personne: '—', email: null, userId: null, telephone: null, objet: 'Dossier introuvable' }

type Admin = ReturnType<typeof createAdminClient>

/**
 * Lignes d'un registre sur la période, plus tous les dossiers à régulariser
 * quelle que soit leur date (ils ne doivent jamais sortir de l'écran).
 */
async function lireRegistre(admin: Admin, table: string, colonnes: string, depuis: string): Promise<LigneBrute[]> {
  const [periode, alertes] = await Promise.all([
    admin.from(table).select(colonnes).gte('created_at', depuis).order('created_at', { ascending: false }).limit(LIMITE),
    admin.from(table).select(colonnes).eq('statut', 'paye').eq('a_regulariser', true).lt('created_at', depuis).limit(LIMITE),
  ])
  return [...(periode.data ?? []), ...(alertes.data ?? [])] as unknown as LigneBrute[]
}

async function ciblesFormations(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data } = await admin
    .from('formation_enrollments')
    .select('id, user_id, phone, formations(titre), profiles!formation_enrollments_user_id_fkey(full_name, email)')
    .in('id', ids)
  for (const r of data ?? []) {
    const formation = r.formations as unknown as { titre?: string } | null
    const profil = r.profiles as unknown as { full_name?: string | null; email?: string | null } | null
    cibles.set(r.id as string, {
      personne: profil?.full_name || profil?.email || '—',
      email: profil?.email ?? null,
      userId: (r.user_id as string | null) ?? null,
      telephone: (r.phone as string | null) ?? null,
      objet: formation?.titre ?? 'Formation supprimée',
    })
  }
  return cibles
}

async function ciblesEvenements(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data: resas } = await admin
    .from('presentiel_reservations')
    .select('id, user_id, prenom, nom, email, phone, session_id')
    .in('id', ids)
  const sessionIds = [...new Set((resas ?? []).map((r) => r.session_id as string))]
  const { data: sessions } = sessionIds.length
    ? await admin.from('presentiel_sessions').select('id, titre').in('id', sessionIds)
    : { data: [] as { id: string; titre: string }[] }
  const titres = new Map((sessions ?? []).map((s) => [s.id as string, s.titre as string]))
  for (const r of resas ?? []) {
    cibles.set(r.id as string, {
      personne: `${r.prenom ?? ''} ${r.nom ?? ''}`.trim() || '—',
      email: (r.email as string | null) ?? null,
      userId: (r.user_id as string | null) ?? null,
      telephone: (r.phone as string | null) ?? null,
      objet: titres.get(r.session_id as string) ?? 'Événement supprimé',
    })
  }
  return cibles
}

/**
 * Cadeaux payés : l'acheteur est la personne, l'objet dit ce qui est offert.
 * WHY: le titre est lu une fois par cible (formation ou événement), pas une
 * fois par cadeau.
 */
async function ciblesCadeaux(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data } = await admin
    .from('cadeaux')
    .select('id, acheteur_nom, acheteur_phone, cible_type, formation_id, session_id, nb_beneficiaires')
    .in('id', ids)
  const titres = new Map<string, string>()
  for (const r of data ?? []) {
    const cadeau = r as unknown as Pick<
      CadeauComplet,
      'id' | 'acheteur_nom' | 'acheteur_phone' | 'cible_type' | 'formation_id' | 'session_id' | 'nb_beneficiaires'
    >
    const cleCible = `${cadeau.cible_type}:${cadeau.formation_id ?? cadeau.session_id}`
    if (!titres.has(cleCible)) titres.set(cleCible, (await lireCible(admin, cadeau))?.titre ?? 'Formation supprimée')
    const nb = cadeau.nb_beneficiaires
    cibles.set(cadeau.id, {
      personne: cadeau.acheteur_nom,
      email: null,
      // Un cadeau se paie sans compte Studia Academy.
      userId: null,
      telephone: cadeau.acheteur_phone,
      objet: `« ${titres.get(cleCible)} » offert à ${nb} personne${nb > 1 ? 's' : ''}`,
    })
  }
  return cibles
}

async function ciblesConcours(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data } = await admin.from('concours_inscriptions').select('id, nom, email, telephone, concours(intitule)').in('id', ids)
  for (const r of data ?? []) {
    const concours = r.concours as unknown as { intitule?: string } | null
    cibles.set(r.id as string, {
      personne: (r.nom as string) || '—',
      email: (r.email as string | null) ?? null,
      // Une demande de préparation se fait sans compte Studia Academy.
      userId: null,
      telephone: (r.telephone as string | null) ?? null,
      objet: `Préparation : ${concours?.intitule ?? 'concours supprimé'}`,
    })
  }
  return cibles
}

async function ciblesFia(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data } = await admin
    .from('fia_inscriptions')
    .select('id, code_public, nom, prenom, email, telephone_whatsapp, fia_sessions(fia_formations(titre))')
    .in('id', ids)
  for (const r of data ?? []) {
    const session = r.fia_sessions as unknown as { fia_formations?: { titre?: string } | null } | null
    cibles.set(r.id as string, {
      personne: `${r.prenom ?? ''} ${r.nom ?? ''}`.trim() || '—',
      email: (r.email as string | null) ?? null,
      // Les inscriptions Formations IA se font sans compte Studia Academy.
      userId: null,
      telephone: (r.telephone_whatsapp as string | null) ?? null,
      objet: `${session?.fia_formations?.titre ?? 'Formation IA'} (${r.code_public ?? '—'})`,
    })
  }
  return cibles
}

function versLigne(origine: OriginePaiement, brute: LigneBrute, cible: Cible): LignePaiementAdmin {
  return {
    origine,
    id: brute.id,
    type:
      origine === 'fia'
        ? 'fia'
        : brute.cible_type === 'cadeau'
          ? 'cadeau'
          : brute.cible_type === 'concours_inscription'
            ? 'concours'
            : brute.cible_type === 'presentiel_reservation'
              ? 'evenement'
              : 'formation',
    personne: cible.personne,
    email: cible.email,
    userId: cible.userId,
    telephone: cible.telephone,
    objet: cible.objet,
    montant: brute.montant,
    montantPaye: brute.montant_paye,
    methode: brute.methode,
    statut: statutAffiche(brute.statut, brute.a_regulariser),
    reference: brute.reference,
    transaction: brute.reference_psp,
    creeLe: brute.created_at,
    confirmeLe: brute.date_confirmation,
    notes: brute.notes,
    reponse: brute.reponse_psp,
  }
}

/**
 * Toutes les transactions Mobile Money de la période, triées (à régulariser
 * d'abord), avec le début de la période (ISO). L'appelant doit avoir vérifié
 * le rôle admin.
 *
 * @example
 * const { lignes, depuis } = await lirePaiements(30)
 */
export async function lirePaiements(jours: number = PERIODE_PAR_DEFAUT_JOURS): Promise<{ lignes: LignePaiementAdmin[]; depuis: string }> {
  const admin = createAdminClient()
  const depuis = new Date(Date.now() - jours * 24 * 3600 * 1000).toISOString()
  const [inscriptions, fia] = await Promise.all([
    lireRegistre(admin, 'paiements_mobile_money', `${COLONNES}, cible_type, cible_id`, depuis),
    lireRegistre(admin, 'fia_paiements', `${COLONNES}, inscription_id`, depuis),
  ])

  const idsDe = (type: LigneBrute['cible_type']) => [
    ...new Set(inscriptions.filter((l) => l.cible_type === type).map((l) => l.cible_id as string)),
  ]
  const [formations, evenements, cadeaux, concours, dossiersFia] = await Promise.all([
    ciblesFormations(admin, idsDe('formation_enrollment')),
    ciblesEvenements(admin, idsDe('presentiel_reservation')),
    ciblesCadeaux(admin, idsDe('cadeau')),
    ciblesConcours(admin, idsDe('concours_inscription')),
    ciblesFia(admin, [...new Set(fia.map((l) => l.inscription_id as string))]),
  ])
  const cibleDe = (l: LigneBrute) =>
    (l.cible_type === 'cadeau'
      ? cadeaux
      : l.cible_type === 'concours_inscription'
        ? concours
        : l.cible_type === 'presentiel_reservation'
          ? evenements
          : formations
    ).get(l.cible_id as string) ?? INCONNUE

  const lignes = trierPaiements([
    ...inscriptions.map((l) => versLigne('inscription', l, cibleDe(l))),
    ...fia.map((l) => versLigne('fia', l, dossiersFia.get(l.inscription_id as string) ?? INCONNUE)),
  ])
  return { lignes, depuis }
}
