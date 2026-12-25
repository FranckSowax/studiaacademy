'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { sendEmail } from '@/lib/email/send'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { cleProposition, messagePropositions, type Proposition } from '@/lib/entreprise/propositions'
import { consumeRateLimit, plafondGenerationDiagnostic } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { controlerCatalogue, lireCatalogue } from './catalogue'
import { genererCode } from './code'
import { effectifsConnus, ficheLisible, type Fiche } from './fiche'
import { genererCatalogue } from './generation'
import { estPerimee } from './lecture'
import { lienQuestionnaire, messagePublication } from './messages'
import { packGenerique } from './pack-generique'
import { proposerFormations, type PropositionDiagnostic } from './propositions-diagnostic'
import { lireReponses } from './reponses-lecture'
import { libelleSecteur } from './secteurs'
import { SEUIL_REPONDANTS, synthesePourStudia } from './synthese'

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
interface Ligne { id: string; statut: string; fiche: Fiche; config: unknown; updated_at: string; demandeur_id?: string | null }

function revalider(id: string) {
  revalidatePath(LISTE)
  revalidatePath(`${LISTE}/${id}`)
  revalidatePath('/entreprise/diagnostic')
}

async function lire(admin: Admin, id: string): Promise<Ligne | null> {
  if (!estUuid(id)) return null
  const { data } = await admin.from('company_diagnostics').select('id, statut, fiche, config, updated_at, demandeur_id').eq('id', id).maybeSingle()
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

const UNICITE_VIOLEE = '23505'
const ESSAIS_CODE = 5
const CATALOGUE_CHANGE: Echec = { ok: false, error: 'Le catalogue a changé depuis l’ouverture de la page. Rechargez-la avant de publier.' }

/**
 * Publie un questionnaire relu : contrôles rejoués, code public posé, gérant prévenu.
 * WHY: les défauts sont recalculés ici et non lus en base — la colonne peut dater d'avant une correction.
 * WHY: `updatedAt` est la version de la ligne affichée à l'écran. Si un autre admin a enregistré
 * depuis, ce qui serait publié n'est plus ce que cet admin a relu : on refuse, et l'écriture
 * elle-même est conditionnée à cette version pour fermer la fenêtre entre lecture et écriture.
 *
 * @example
 * const r = await publierDiagnostic(diagnostic.id, diagnostic.updated_at)
 * if (r.ok) afficher(lienQuestionnaire(r.code))
 */
export async function publierDiagnostic(
  id: string,
  updatedAt: string,
): Promise<{ ok: true; code: string; notifie: { email: boolean; whatsapp: boolean }; prospection?: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (ligne.statut !== 'a_valider') return { ok: false, error: 'Cette demande n’est pas en relecture.' }
  if (typeof updatedAt !== 'string' || !updatedAt || ligne.updated_at !== updatedAt) return CATALOGUE_CHANGE
  const catalogue = lireCatalogue(ligne.config)
  if (!catalogue || controlerCatalogue(catalogue, ligne.fiche.departements).length > 0) {
    return { ok: false, error: 'Corrigez les points signalés avant de publier.' }
  }

  let code: string | null = null
  for (let essai = 0; essai < ESSAIS_CODE && !code; essai++) {
    const candidat = genererCode()
    const { data, error } = await admin
      .from('company_diagnostics')
      .update({ statut: 'publie', code: candidat, defauts: [], publie_le: new Date().toISOString() })
      .eq('id', id)
      .in('statut', ['a_valider'])
      .eq('updated_at', updatedAt)
      .select('id')
    if (error?.code === UNICITE_VIOLEE) continue
    if (error || (data ?? []).length === 0) {
      if (error) console.error(`[diagnostic-ia] publication impossible (${error.code})`)
      return { ok: false, error: 'Publication impossible. Rechargez la page.' }
    }
    code = candidat
  }
  if (!code) return { ok: false, error: 'Publication impossible. Réessayez.' }

  // Diagnostic de prospection (créé par l'admin, sans compte client) : rien ne part automatiquement.
  // WHY: le prospect n'a pas demandé ce diagnostic ; l'invitation est relue et envoyée par l'équipe.
  if (ligne.demandeur_id === null) {
    revalider(id)
    return { ok: true, code, notifie: { email: false, whatsapp: false }, prospection: true }
  }

  // Les messages ne doivent jamais faire échouer la publication : le gérant retrouve le lien dans son espace.
  const message = messagePublication(ligne.fiche.nom, lienQuestionnaire(code))
  const [email, whatsapp] = await Promise.all([
    ligne.fiche.contact.email ? sendEmail({ to: ligne.fiche.contact.email, subject: message.sujet, text: message.texte }).catch(() => false) : false,
    ligne.fiche.contact.telephone ? sendWhatsApp(ligne.fiche.contact.telephone, message.whatsapp).catch(() => false) : false,
  ])
  revalider(id)
  return { ok: true, code, notifie: { email, whatsapp } }
}

/** Clôt un questionnaire publié : le lien n'accepte plus de réponses. */
export async function cloreDiagnostic(id: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (!(await majSi(admin, id, ['publie'], { statut: 'clos', clos_le: new Date().toISOString() }))) {
    return { ok: false, error: 'Seul un questionnaire publié peut être clos.' }
  }
  revalider(id)
  return { ok: true }
}

const PROPOSITIONS = 'company_proposals'
const CONTRAINTE_VIOLEE = '23514'
const MIGRATION_DIAGNOSTIC =
  'Appliquez la migration 20261218120000_company_diagnostics.sql pour activer les propositions issues du diagnostic.'

type BilanPropositions = { ok: true; ajoutees: number; mises_a_jour: number; retirees: number }
type Existante = Pick<Proposition, 'id' | 'type' | 'catalogue_ref' | 'titre' | 'statut' | 'origine'>

/** Clé d'une proposition du diagnostic : son titre normalisé, comme pour toute proposition sur mesure. */
const cleDiagnostic = (p: PropositionDiagnostic) => cleProposition({ type: 'sur_mesure', catalogue_ref: null, titre: p.titre })

/** Seule une suggestion du diagnostic restée sans décision peut être réécrite ou retirée. */
const remplacable = (p: Existante) => p.origine === 'diagnostic' && p.statut === 'proposee'

function echecPropositions(code: string | undefined): Echec {
  console.error(`[diagnostic-ia] propositions non enregistrées (${code})`)
  // WHY: sans la migration du lot 1, la contrainte d'origine refuse « diagnostic ».
  return { ok: false, error: code === CONTRAINTE_VIOLEE ? MIGRATION_DIAGNOSTIC : messagePropositions(code) }
}

const ENREGISTREMENT_PARTIEL: Echec = { ok: false, error: 'Les propositions n’ont été enregistrées qu’en partie. Relancez l’action.' }

/**
 * Insère les propositions nouvelles ; rend le nombre de lignes réellement ajoutées.
 * WHY: deux clics simultanés lisent le même dossier et veulent insérer les mêmes titres. L'index
 * unique refuse alors tout le lot du second (23505). Ce n'est pas une panne : les propositions
 * sont reprises une à une, celles que l'autre clic a déjà écrites étant tenues pour présentes.
 */
async function insererPropositions(admin: Admin, companyId: string, nouvelles: PropositionDiagnostic[], userId: string): Promise<number | Echec> {
  if (nouvelles.length === 0) return 0
  const ligne = (p: PropositionDiagnostic) => ({
    company_id: companyId, type: 'sur_mesure', catalogue_ref: null, titre: p.titre.slice(0, 200),
    justification: p.justification, score: p.score, origine: 'diagnostic', cree_par: userId,
  })
  const lot = await admin.from(PROPOSITIONS).insert(nouvelles.map(ligne))
  if (!lot.error) return nouvelles.length
  if (lot.error.code !== UNICITE_VIOLEE) return echecPropositions(lot.error.code)
  let ajoutees = 0
  for (const p of nouvelles) {
    const { error } = await admin.from(PROPOSITIONS).insert(ligne(p))
    if (!error) ajoutees++
    else if (error.code !== UNICITE_VIOLEE) return echecPropositions(error.code)
  }
  return ajoutees
}

/**
 * Verse les propositions calculées dans le dossier de l'entreprise sans écraser une décision.
 * WHY: chaque écriture répète en base les conditions « origine diagnostic, encore proposée » —
 * une proposition retenue ou écartée entre la lecture et l'écriture n'est donc pas touchée.
 * WHY: une mise à jour ou un retrait refusé par la base n'est pas passé sous silence — l'admin
 * croirait le dossier à jour. Les autres écritures vont au bout, puis l'action se dit partielle.
 */
async function ecrirePropositions(
  admin: Admin,
  companyId: string,
  calculees: PropositionDiagnostic[],
  userId: string,
): Promise<BilanPropositions | Echec> {
  const lues = await admin.from(PROPOSITIONS).select('id, type, catalogue_ref, titre, statut, origine').eq('company_id', companyId)
  if (lues.error) return echecPropositions(lues.error.code)
  const parCle = new Map(((lues.data ?? []) as Existante[]).map((p) => [cleProposition(p), p]))

  const ajoutees = await insererPropositions(admin, companyId, calculees.filter((p) => !parCle.has(cleDiagnostic(p))), userId)
  if (typeof ajoutees !== 'number') return ajoutees

  let partiel = false
  let misesAJour = 0
  for (const p of calculees) {
    const existante = parCle.get(cleDiagnostic(p))
    if (!existante || !remplacable(existante)) continue
    const { data, error } = await admin
      .from(PROPOSITIONS)
      .update({ justification: p.justification, score: p.score })
      .eq('company_id', companyId)
      .eq('origine', 'diagnostic')
      .eq('statut', 'proposee')
      .eq('id', existante.id)
      .select('id')
    if (error) {
      console.error(`[diagnostic-ia] proposition non mise à jour (${error.code})`)
      partiel = true
    } else if ((data ?? []).length > 0) misesAJour++
  }

  // Les suggestions du diagnostic que ce calcul ne reprend plus disparaissent ; rien d'autre.
  const reprises = new Set(calculees.map(cleDiagnostic))
  const perimees = [...parCle.entries()].filter(([cle, p]) => remplacable(p) && !reprises.has(cle)).map(([, p]) => p.id)
  let retirees = 0
  if (perimees.length > 0) {
    const { data, error } = await admin
      .from(PROPOSITIONS)
      .delete()
      .eq('company_id', companyId)
      .eq('origine', 'diagnostic')
      .eq('statut', 'proposee')
      .in('id', perimees)
      .select('id')
    if (error) {
      console.error(`[diagnostic-ia] anciennes propositions non retirées (${error.code})`)
      partiel = true
    } else retirees = (data ?? []).length
  }
  if (partiel) return ENREGISTREMENT_PARTIEL
  return { ok: true, ajoutees, mises_a_jour: misesAJour, retirees }
}

/**
 * Existe-t-il, pour la même entreprise, un diagnostic publié ou clos créé après celui-ci ?
 * Null si la base n'a pas pu répondre.
 * WHY: les propositions d'origine « diagnostic » d'un dossier sont réécrites à chaque calcul.
 * Lancé depuis un ancien diagnostic, le calcul remplacerait celles du plus récent.
 */
async function existePlusRecent(admin: Admin, companyId: string, creeLe: string): Promise<boolean | null> {
  const { data, error } = await admin
    .from('company_diagnostics')
    .select('id')
    .eq('company_id', companyId)
    .in('statut', ['publie', 'clos'])
    .gt('created_at', creeLe)
    .limit(1)
  if (error) {
    console.error(`[diagnostic-ia] recherche d'un diagnostic plus récent impossible (${error.code})`)
    return null
  }
  return (data ?? []).length > 0
}

/**
 * « Proposer des formations » : calcule les propositions à partir des réponses cohérentes et
 * les verse dans le dossier de l'entreprise (origine « diagnostic »). Les propositions déjà
 * retenues, écartées ou d'une autre origine ne sont jamais modifiées ni retirées.
 *
 * @example
 * const r = await proposerFormationsDiagnostic(diagnostic.id)
 * if (r.ok) afficher(`${r.ajoutees} ajoutée(s), ${r.mises_a_jour} mise(s) à jour, ${r.retirees} retirée(s)`)
 */
export async function proposerFormationsDiagnostic(id: string): Promise<BilanPropositions | Echec> {
  const { userId } = await requireAdmin()
  if (!estUuid(id)) return INTROUVABLE
  const admin = createAdminClient()
  const { data } = await admin.from('company_diagnostics').select('id, company_id, statut, fiche, config, created_at').eq('id', id).maybeSingle()
  const demande = data as { company_id: string; statut: string; fiche: unknown; config: unknown; created_at: string } | null
  if (!demande) return INTROUVABLE
  if (!['publie', 'clos'].includes(demande.statut)) {
    return { ok: false, error: 'Publiez le questionnaire avant de proposer des formations.' }
  }
  const catalogue = lireCatalogue(demande.config)
  if (!catalogue || !ficheLisible(demande.fiche)) return { ok: false, error: 'Le catalogue de cette demande est illisible.' }
  if (!effectifsConnus(demande.fiche)) {
    return { ok: false, error: 'Renseignez d’abord l’effectif de chaque département : sans lui, aucune formation n’est proposée.' }
  }
  const plusRecent = await existePlusRecent(admin, demande.company_id, demande.created_at)
  if (plusRecent === null) return { ok: false, error: 'Vérification impossible pour le moment. Réessayez.' }
  if (plusRecent) {
    return { ok: false, error: 'Un diagnostic plus récent existe pour cette entreprise : proposez les formations depuis celui-ci.' }
  }

  const lu = await lireReponses(admin, id)
  if (lu.erreur) return { ok: false, error: 'Les réponses sont illisibles pour le moment.' }
  // WHY: au-delà du plafond de lecture, la synthèse ignorerait une partie des réponses sans le dire.
  if (lu.tronque) return { ok: false, error: 'Trop de réponses pour un calcul fiable : contactez l’équipe technique.' }
  const synthese = synthesePourStudia(lu.reponses, demande.fiche, catalogue)
  if (synthese.repondants < SEUIL_REPONDANTS) return { ok: false, error: 'Il faut au moins 3 réponses cohérentes.' }

  const bilan = await ecrirePropositions(admin, demande.company_id, proposerFormations(synthese), userId)
  // Même partiel, l'enregistrement a pu changer le dossier : les pages sont relues dans tous les cas.
  revalidatePath(`${LISTE}/${id}`)
  revalidatePath(`/admin/entreprise/${demande.company_id}`)
  return bilan
}

/**
 * Supprime une réponse (doublon, essai) d'un diagnostic.
 * WHY: la suppression est filtrée sur l'identifiant de la réponse ET sur celui du diagnostic :
 * un identifiant de réponse venu d'ailleurs ne supprime rien.
 *
 * @example
 * const r = await supprimerReponse(diagnostic.id, reponse.id)
 * if (!r.ok) afficher(r.error)
 */
export async function supprimerReponse(id: string, reponseId: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const introuvable: Echec = { ok: false, error: 'Réponse introuvable.' }
  if (!estUuid(id) || !estUuid(reponseId)) return introuvable
  const { data, error } = await createAdminClient()
    .from('company_diagnostic_responses')
    .delete()
    .eq('id', reponseId)
    .eq('diagnostic_id', id)
    .select('id')
  if (error) {
    console.error(`[diagnostic-ia] suppression d'une réponse impossible (${error.code})`)
    return { ok: false, error: 'Suppression impossible. Réessayez.' }
  }
  if ((data ?? []).length === 0) return introuvable
  revalider(id)
  return { ok: true }
}
