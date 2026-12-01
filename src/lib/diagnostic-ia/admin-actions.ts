'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { consumeRateLimit, plafondGenerationDiagnostic } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { controlerCatalogue, lireCatalogue } from './catalogue'
import type { Fiche } from './fiche'
import { genererCatalogue } from './generation'
import { estPerimee } from './lecture'
import { packGenerique } from './pack-generique'
import { libelleSecteur } from './secteurs'

/**
 * Actions de l'admin sur une demande de diagnostic IA. Chaque action commence par
 * requireAdmin() : un compte non admin est renvoyé avant toute lecture ou écriture.
 */

type Echec = { ok: false; error: string }
type AvecDefauts = { ok: true; defauts: string[] } | Echec
const INTROUVABLE: Echec = { ok: false, error: 'Demande introuvable.' }
const LISTE = '/admin/entreprise/diagnostics'
const DEJA_EN_COURS: Echec = { ok: false, error: 'Une génération est déjà en cours.' }

type Admin = ReturnType<typeof createAdminClient>
interface Ligne { id: string; statut: string; fiche: Fiche; config: unknown; updated_at: string }

function revalider(id: string) {
  revalidatePath(LISTE)
  revalidatePath(`${LISTE}/${id}`)
  revalidatePath('/entreprise/diagnostic')
}

async function lire(admin: Admin, id: string): Promise<Ligne | null> {
  if (!estUuid(id)) return null
  const { data } = await admin.from('company_diagnostics').select('id, statut, fiche, config, updated_at').eq('id', id).maybeSingle()
  return (data as Ligne | null) ?? null
}

/**
 * Mise à jour conditionnée au statut attendu : faux si une autre action est passée entre-temps
 * ou si l'écriture a échoué. `updatedAt` resserre la condition à la version lue de la ligne.
 */
async function majSi(admin: Admin, id: string, statuts: string[], valeurs: Record<string, unknown>, updatedAt?: string): Promise<boolean> {
  let requete = admin.from('company_diagnostics').update(valeurs).eq('id', id).in('statut', statuts)
  if (updatedAt) requete = requete.eq('updated_at', updatedAt)
  const { data, error } = await requete.select('id')
  if (error) console.error(`[diagnostic-ia] mise à jour impossible (${error.code})`)
  return !error && (data ?? []).length > 0
}

/**
 * Condition supplémentaire pour reprendre une génération périmée.
 * WHY: le statut ne change pas (« generation » → « generation » ou autre), il ne départage donc
 * pas deux reprises concurrentes ; `updated_at`, réécrit par le déclencheur à chaque écriture, si.
 */
const verrouReprise = (ligne: Ligne) => (ligne.statut === 'generation' ? ligne.updated_at : undefined)

/** Où ranger la ligne quand une génération n'aboutit pas : un catalogue déjà relu reste éditable. */
const statutDeRepli = (ligne: Ligne) => (ligne.config ? 'a_valider' : 'demande')

/**
 * Fait écrire le catalogue par le modèle. Verrou d'état : deux clics ne lancent qu'un appel.
 *
 * @example
 * const r = await genererDiagnostic(id)
 * if (r.ok) afficher(r.defauts)
 */
export async function genererDiagnostic(id: string): Promise<AvecDefauts> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE

  if (ligne.statut === 'generation' && !estPerimee(ligne)) return DEJA_EN_COURS
  if (!['demande', 'a_valider', 'generation'].includes(ligne.statut)) return { ok: false, error: 'Cette demande ne peut plus être générée.' }
  const repli = statutDeRepli(ligne)

  // WHY: le verrou d'abord, le plafond ensuite — un double clic ne consomme qu'une génération.
  if (!(await majSi(admin, id, [ligne.statut], { statut: 'generation', erreur: null }, verrouReprise(ligne)))) return DEJA_EN_COURS
  if (!(await consumeRateLimit('diag-generation:jour', plafondGenerationDiagnostic()))) {
    await majSi(admin, id, ['generation'], { statut: repli })
    return { ok: false, error: 'Plafond de générations atteint pour aujourd’hui.' }
  }

  const secteur = libelleSecteur(ligne.fiche.secteur)
  const r = await genererCatalogue(ligne.fiche, secteur)
  if (!r.ok) {
    await majSi(admin, id, ['generation'], { statut: repli, erreur: r.error })
    revalider(id)
    return r
  }
  const enregistre = await majSi(admin, id, ['generation'], {
    statut: 'a_valider',
    config: r.catalogue,
    defauts: r.defauts,
    origine_config: 'modele',
    modele: r.trace.modele,
    jetons_entree: r.trace.jetonsEntree,
    jetons_sortie: r.trace.jetonsSortie,
    cout: r.trace.cout,
    erreur: null,
    genere_le: new Date().toISOString(),
  })
  if (!enregistre) {
    const error = 'Le catalogue a été généré mais n’a pas pu être enregistré. Réessayez.'
    await majSi(admin, id, ['generation'], { statut: repli, erreur: error })
    revalider(id)
    return { ok: false, error }
  }
  revalider(id)
  return { ok: true, defauts: r.defauts }
}

/** Part du catalogue de secours, sans modèle. */
export async function utiliserPackGenerique(id: string): Promise<AvecDefauts> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (ligne.statut === 'generation' && !estPerimee(ligne)) return DEJA_EN_COURS
  if (!['demande', 'a_valider', 'generation'].includes(ligne.statut)) return { ok: false, error: 'Cette demande ne peut plus être modifiée.' }
  const catalogue = packGenerique(ligne.fiche.departements)
  const defauts = controlerCatalogue(catalogue, ligne.fiche.departements)
  const valeurs = { statut: 'a_valider', config: catalogue, defauts, origine_config: 'pack', erreur: null }
  if (!(await majSi(admin, id, [ligne.statut], valeurs, verrouReprise(ligne)))) {
    return { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }
  }
  revalider(id)
  return { ok: true, defauts }
}

/** Enregistre le catalogue corrigé par l'admin et recalcule ses défauts. */
export async function enregistrerCatalogue(id: string, saisie: unknown): Promise<AvecDefauts> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (ligne.statut !== 'a_valider') return { ok: false, error: 'Cette demande n’est pas en relecture.' }
  const catalogue = lireCatalogue(saisie)
  if (!catalogue) return { ok: false, error: 'Catalogue invalide.' }
  const defauts = controlerCatalogue(catalogue, ligne.fiche.departements)
  if (!(await majSi(admin, id, ['a_valider'], { config: catalogue, defauts }))) {
    return { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }
  }
  revalider(id)
  return { ok: true, defauts }
}

/** Refuse une demande, avec un motif montré au gérant. */
export async function refuserDiagnostic(id: string, motif: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const texte = (motif ?? '').trim().slice(0, 300)
  if (!texte) return { ok: false, error: 'Indiquez le motif du refus.' }
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  const refusable = ['demande', 'a_valider'].includes(ligne.statut) || estPerimee(ligne)
  if (!refusable || !(await majSi(admin, id, [ligne.statut], { statut: 'refuse', motif_refus: texte }, verrouReprise(ligne)))) {
    return { ok: false, error: 'Cette demande ne peut plus être refusée.' }
  }
  revalider(id)
  return { ok: true }
}
