// ============================================
// Suivi des candidats inscrits — lectures, écritures et passage horaire (service_role)
// ============================================
// L'appelant a vérifié les droits : requireAdmin(), le jeton du dossier, la clé
// des agents ou le secret des tâches planifiées. Jamais de nom ni de numéro dans
// les journaux.

import { randomBytes } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAppConfig } from '@/lib/config/app-config'
import { ADRESSE_STUDIA } from '@/lib/formateur/depots-regles'
import { sendSiteFollowUp } from '@/lib/inbox/site-request'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import { aujourdhuiLibreville } from './regles'
import {
  annonceLesDates,
  BUCKET_DOSSIERS,
  datesDossier,
  heureEnvoi,
  JOURS_CONSERVATION,
  messagesDus,
  type EtatDossier,
  type MessageDu,
  type ModeEnvoi,
  type PieceDossier,
} from './suivi-regles'

export const MIGRATION_SUIVI_CONCOURS = 'Appliquez la migration 20270105120000_concours_suivi.sql pour activer le suivi des inscrits.'
const INDISPONIBLE = 'Lecture du suivi impossible. Réessayez dans un instant.'
const erreurDe = (code: string | undefined) => (TABLE_ABSENTE.has(code ?? '') || code === 'PGRST200' || code === '42703' ? MIGRATION_SUIVI_CONCOURS : INDISPONIBLE)

export interface MessageSuivi {
  id: string
  cle: string
  texte: string
  statut: 'a_valider' | 'envoi' | 'envoye' | 'echec' | 'ignore'
  envoye_le: string | null
  created_at: string
}

export interface ConcoursSuivi {
  id: string
  ref_agent: string | null
  slug: string
  intitule: string
  organisme: string
  date_ouverture: string | null
  date_limite: string | null
  date_epreuve: string | null
  date_resultats: string | null
  dates_note: string | null
  nationalites: string | null
  conditions: string | null
  frais: string | null
  inscription_mode: string | null
  pieces: string[]
  etapes: string[]
  pieges: string[]
  url_officielle: string | null
}

export interface Dossier extends Omit<EtatDossier, 'concours' | 'pieces'> {
  id: string
  inscription_id: string
  telephone: string
  date_naissance: string | null
  nationalite: string | null
  diplome: string | null
  consentement_le: string | null
  numero_dossier: string | null
  pieces: (PieceDossier & { chemin: string | null })[]
  messages: MessageSuivi[]
  concours: ConcoursSuivi
}

const COLONNES =
  '*, pieces:concours_dossier_pieces(id, rang, intitule, statut, nom_fichier, commentaire, revue_le, chemin), ' +
  'messages:concours_dossier_messages(id, cle, texte, statut, envoye_le, created_at), ' +
  'inscription:concours_inscriptions!inner(nom, telephone, statut, paiement_statut, concours!inner(id, ref_agent, slug, intitule, organisme, ' +
  'date_ouverture, date_limite, date_epreuve, date_resultats, dates_note, nationalites, conditions, frais, inscription_mode, pieces, etapes, pieges, url_officielle))'

interface LigneBrute extends Omit<Dossier, 'nom' | 'telephone' | 'arrete' | 'concours'> {
  inscription: { nom: string; telephone: string; statut: string; paiement_statut: string; concours: ConcoursSuivi }
}

function versDossier({ inscription, ...l }: LigneBrute): Dossier {
  return {
    ...l,
    pieces: [...l.pieces].sort((a, b) => a.rang - b.rang),
    messages: [...l.messages].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    nom: inscription.nom,
    telephone: inscription.telephone,
    arrete: inscription.statut === 'abandon' || inscription.paiement_statut === 'rembourse',
    concours: inscription.concours,
  }
}

/** Tous les dossiers, les plus récents d'abord. */
export async function lireDossiers(db: SupabaseClient): Promise<{ dossiers: Dossier[]; erreur: string | null }> {
  const { data, error } = await db.from('concours_dossiers').select(COLONNES).order('created_at', { ascending: false }).limit(1000)
  if (error) return { dossiers: [], erreur: erreurDe(error.code) }
  return { dossiers: ((data ?? []) as unknown as LigneBrute[]).map(versDossier), erreur: null }
}

/** Un dossier, par identifiant ou par jeton. Une panne n'est pas un dossier absent. */
export async function lireDossier(db: SupabaseClient, cle: { id: string } | { jeton: string }): Promise<{ dossier: Dossier | null; erreur: string | null }> {
  const [colonne, valeur] = 'id' in cle ? ['id', cle.id] : ['jeton', cle.jeton]
  const { data, error } = await db.from('concours_dossiers').select(COLONNES).eq(colonne, valeur).maybeSingle()
  if (error) return { dossier: null, erreur: erreurDe(error.code) }
  return { dossier: data ? versDossier(data as unknown as LigneBrute) : null, erreur: null }
}

/**
 * Ouvre le dossier d'une demande, avec les pièces de la fiche du concours.
 * Rejouable : une demande n'a qu'un dossier. Ne lève jamais.
 */
export async function ouvrirDossier(db: SupabaseClient, inscriptionId: string): Promise<{ id: string | null; erreur: string | null }> {
  const { data: i, error: lecture } = await db
    .from('concours_inscriptions')
    .select('id, statut, concours(pieces)')
    .eq('id', inscriptionId)
    .maybeSingle()
  if (lecture || !i) return { id: null, erreur: 'Demande introuvable.' }
  const { error } = await db
    .from('concours_dossiers')
    .upsert({ inscription_id: inscriptionId, jeton: randomBytes(24).toString('base64url') }, { onConflict: 'inscription_id', ignoreDuplicates: true })
  if (error) return { id: null, erreur: erreurDe(error.code) }
  const { data: d } = await db.from('concours_dossiers').select('id').eq('inscription_id', inscriptionId).maybeSingle()
  if (!d) return { id: null, erreur: INDISPONIBLE }

  // WHY: les pièces se reposent à chaque appel (doublons ignorés) : une ouverture
  // interrompue entre les deux écritures se répare au passage suivant.
  const pieces = ((i.concours as unknown as { pieces: string[] } | null)?.pieces ?? []).slice(0, 50)
  if (pieces.length) {
    const { error: erreurPieces } = await db.from('concours_dossier_pieces').upsert(
      pieces.map((intitule, n) => ({ dossier_id: d.id, rang: n + 1, intitule: intitule.slice(0, 300) })),
      { onConflict: 'dossier_id,rang', ignoreDuplicates: true },
    )
    if (erreurPieces) return { id: null, erreur: INDISPONIBLE }
  }
  if (['nouvelle', 'contactee', 'inscrite_prepa'].includes(i.statut as string)) {
    await db.from('concours_inscriptions').update({ statut: 'dossier_en_cours', updated_at: new Date().toISOString() }).eq('id', inscriptionId)
  }
  return { id: d.id as string, erreur: null }
}

// ─── Réglage d'envoi ────────────────────────

const CLE_REGLAGE = 'concours_suivi'

/** « validation » par défaut : rien ne part sans un clic de l'équipe. */
export async function lireModeEnvoi(db: SupabaseClient): Promise<ModeEnvoi> {
  const { data } = await db.from('wa_settings').select('value').eq('key', CLE_REGLAGE).maybeSingle()
  return (data?.value as { envoi?: unknown } | null)?.envoi === 'auto' ? 'auto' : 'validation'
}

export async function ecrireModeEnvoi(db: SupabaseClient, envoi: ModeEnvoi): Promise<boolean> {
  const { error } = await db.from('wa_settings').upsert({ key: CLE_REGLAGE, value: { envoi } }, { onConflict: 'key' })
  return !error
}

// ─── Messages ───────────────────────────────

const TRAITES = ['envoye', 'ignore', 'envoi']
const jour = (iso: string) => aujourdhuiLibreville(new Date(iso))

/** Messages dus maintenant pour ce dossier. */
function dusPour(d: Dossier, maintenant: Date): MessageDu[] {
  const envois = d.messages.map((m) => m.envoye_le).filter((v): v is string => !!v).sort()
  return messagesDus(d, {
    aujourdHui: aujourdhuiLibreville(maintenant),
    traitees: new Set(d.messages.filter((m) => TRAITES.includes(m.statut)).map((m) => m.cle)),
    dernierEnvoi: envois.length ? jour(envois.at(-1)!) : null,
    siteUrl: getAppConfig().brand.siteUrl,
    adresse: ADRESSE_STUDIA,
  })
}

/** Aligne les messages en attente sur ce qui est dû : ajoute, met à jour, retire ce qui ne l'est plus. */
export async function alignerMessages(db: SupabaseClient, d: Dossier, maintenant = new Date()): Promise<void> {
  const dus = dusPour(d, maintenant)
  const attente = d.messages.filter((m) => m.statut === 'a_valider' || m.statut === 'echec')
  const perimes = attente.filter((m) => !dus.some((x) => x.cle === m.cle)).map((m) => m.id)
  if (perimes.length) await db.from('concours_dossier_messages').delete().in('id', perimes).in('statut', ['a_valider', 'echec'])
  for (const m of attente) {
    const du = dus.find((x) => x.cle === m.cle)
    if (du && du.texte !== m.texte) await db.from('concours_dossier_messages').update({ texte: du.texte }).eq('id', m.id).in('statut', ['a_valider', 'echec'])
  }
  const nouveaux = dus.filter((x) => !attente.some((m) => m.cle === x.cle))
  if (nouveaux.length) {
    await db
      .from('concours_dossier_messages')
      .upsert(nouveaux.map((x) => ({ dossier_id: d.id, ...x })), { onConflict: 'dossier_id,cle', ignoreDuplicates: true })
  }
}

/** Relit un dossier puis aligne ses messages (après un geste du candidat ou de l'équipe). */
export async function rafraichirMessages(db: SupabaseClient, dossierId: string): Promise<void> {
  const { dossier } = await lireDossier(db, { id: dossierId })
  if (dossier) await alignerMessages(db, dossier)
}

async function noterDates(db: SupabaseClient, d: Dossier, cle: string, maintenant: Date): Promise<void> {
  if (!annonceLesDates(cle)) return
  const { limite, epreuve, resultats } = datesDossier(d, aujourdhuiLibreville(maintenant))
  await db.from('concours_dossiers').update({ dates_annoncees: { limite, epreuve, resultats } }).eq('id', d.id)
}

/**
 * Envoie un message en attente. Le texte est recalculé au moment de l'envoi ;
 * l'écriture conditionnelle du statut empêche un double envoi (deux clics, ou
 * un clic pendant le passage horaire).
 */
export async function envoyerMessage(db: SupabaseClient, dossierId: string, messageId: string, maintenant = new Date()): Promise<{ ok: true } | { ok: false; error: string }> {
  const { dossier: d, erreur } = await lireDossier(db, { id: dossierId })
  if (!d) return { ok: false, error: erreur ?? 'Dossier introuvable.' }
  const m = d.messages.find((x) => x.id === messageId)
  if (!m || (m.statut !== 'a_valider' && m.statut !== 'echec')) return { ok: false, error: 'Ce message est déjà traité.' }
  const du = dusPour(d, maintenant).find((x) => x.cle === m.cle)
  if (!du) {
    await alignerMessages(db, d, maintenant)
    return { ok: false, error: 'Ce message n’est plus d’actualité : il a été retiré.' }
  }
  const { data: pris } = await db
    .from('concours_dossier_messages')
    .update({ statut: 'envoi', texte: du.texte })
    .eq('id', m.id)
    .eq('statut', m.statut)
    .select('id')
  if (pris?.length !== 1) return { ok: false, error: 'Ce message est déjà en cours d’envoi.' }

  const r = await sendSiteFollowUp(
    d.telephone,
    { kind: 'concours', name: d.nom, title: d.concours.intitule, page: `/concours/${d.concours.slug}` },
    du.texte,
    { id: 'suivi-concours', name: 'Suivi concours' },
  )
  await db
    .from('concours_dossier_messages')
    .update(r.sent ? { statut: 'envoye', envoye_le: maintenant.toISOString() } : { statut: r.reason === 'quota atteint' ? 'a_valider' : 'echec' })
    .eq('id', m.id)
  if (!r.sent) return { ok: false, error: `Message non envoyé : ${r.reason}.` }
  await noterDates(db, d, m.cle, maintenant)
  return { ok: true }
}

/** Écarte un message : il ne sera pas reproposé. Les dates qu'il annonçait sont tenues pour connues. */
export async function ecarterMessage(db: SupabaseClient, dossierId: string, messageId: string): Promise<boolean> {
  const { dossier: d } = await lireDossier(db, { id: dossierId })
  const m = d?.messages.find((x) => x.id === messageId)
  if (!d || !m) return false
  const { data } = await db.from('concours_dossier_messages').update({ statut: 'ignore' }).eq('id', m.id).in('statut', ['a_valider', 'echec']).select('id')
  if (data?.length !== 1) return false
  await noterDates(db, d, m.cle, new Date())
  return true
}

// ─── Passage horaire ────────────────────────

const ENVOIS_MAX_PAR_PASSAGE = 25
const PAUSE_MS = 3_000
const JOUR_MS = 86_400_000

export interface BilanPassage {
  ouverts: number
  envoyes: number
  echecs: number
  fichiers_supprimes: number
}

/** Supprime les fichiers des dossiers clos depuis plus de JOURS_CONSERVATION jours. */
async function purger(db: SupabaseClient, maintenant: Date): Promise<number> {
  const { data } = await db
    .from('concours_dossiers')
    .select('id')
    .lt('clos_le', new Date(maintenant.getTime() - JOURS_CONSERVATION * JOUR_MS).toISOString())
    .not('consentement_le', 'is', null)
    .limit(20)
  let total = 0
  for (const { id } of (data ?? []) as { id: string }[]) {
    // WHY: on liste le dossier de stockage plutôt que la table, pour prendre aussi les envois interrompus.
    const { data: fichiers, error } = await db.storage.from(BUCKET_DOSSIERS).list(id, { limit: 200 })
    if (error) continue
    if (fichiers?.length) {
      const { error: echec } = await db.storage.from(BUCKET_DOSSIERS).remove(fichiers.map((f) => `${id}/${f.name}`))
      if (echec) continue
      total += fichiers.length
    }
    await db.from('concours_dossier_pieces').update({ chemin: null, nom_fichier: null, chemin_attente: null, nom_attente: null }).eq('dossier_id', id)
    await db.from('concours_dossiers').update({ consentement_le: null }).eq('id', id)
  }
  return total
}

/**
 * Passage horaire : ouvre les dossiers des demandes payées, prépare les messages
 * dus, les envoie si l'équipe a choisi l'envoi automatique, supprime les vieux
 * fichiers. Renvoie null tant que la migration n'est pas appliquée.
 */
export async function passerSuiviConcours(db: SupabaseClient, maintenant = new Date(), pause = PAUSE_MS): Promise<BilanPassage | null> {
  const bilan: BilanPassage = { ouverts: 0, envoyes: 0, echecs: 0, fichiers_supprimes: 0 }
  const { data: payees, error } = await db
    .from('concours_inscriptions')
    .select('id, concours_dossiers(id)')
    .eq('paiement_statut', 'paye')
    .neq('statut', 'abandon')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) return null
  // Relation un-à-un : PostgREST rend un objet ou null (une liste avec d'anciennes versions).
  const sans = ((payees ?? []) as unknown as { id: string; concours_dossiers: unknown }[]).filter(
    (p) => !p.concours_dossiers || (Array.isArray(p.concours_dossiers) && p.concours_dossiers.length === 0),
  )
  for (const p of sans) if ((await ouvrirDossier(db, p.id)).id) bilan.ouverts += 1

  // Un dossier clos depuis peu peut encore devoir son message de résultat.
  const actif = (d: Dossier) => !d.clos_le || maintenant.getTime() - Date.parse(d.clos_le) < 4 * JOUR_MS
  const lus = await lireDossiers(db)
  if (lus.erreur) return null
  for (const d of lus.dossiers) if (actif(d) || d.messages.some((m) => m.statut === 'a_valider')) await alignerMessages(db, d, maintenant)

  if ((await lireModeEnvoi(db)) === 'auto' && heureEnvoi(maintenant)) {
    const relus = await lireDossiers(db)
    for (const d of relus.dossiers) {
      if (bilan.envoyes + bilan.echecs >= ENVOIS_MAX_PAR_PASSAGE) break
      // Un seul message par candidat et par passage, dans l'ordre d'importance. Un échec
      // attend l'équipe : WhatsApp a pu livrer le message sans répondre à temps.
      const premier = dusPour(d, maintenant)
        .map((x) => d.messages.find((m) => m.cle === x.cle && m.statut === 'a_valider'))
        .find((m) => m)
      if (!premier) continue
      const r = await envoyerMessage(db, d.id, premier.id, maintenant)
      if (r.ok) bilan.envoyes += 1
      else bilan.echecs += 1
      if (pause) await new Promise((ok) => setTimeout(ok, pause))
    }
  }
  bilan.fichiers_supprimes = await purger(db, maintenant)
  return bilan
}
