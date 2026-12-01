import type { createAdminClient } from '@/lib/supabase/admin'
import type { PropositionCalculee } from './analyse'
import { normaliser } from './analyse'

/**
 * Formations proposées à une entreprise : lecture, enregistrement du
 * résultat d'une analyse et file des formations sur mesure à créer.
 *
 * Serveur uniquement, avec la clé de service : à n'appeler que derrière
 * requireAdmin().
 */

type Admin = ReturnType<typeof createAdminClient>

/**
 * Préfixe de `catalogue_ref` pour une formation du catalogue Studia
 * Academy (formations en ligne) : `formation:<uuid>`. Les formations
 * entreprise gardent leur référence F1…F8.
 */
export const REF_FORMATION = 'formation:'
export const estFormationEnLigne = (ref: string | null | undefined) => !!ref && ref.startsWith(REF_FORMATION)

/**
 * Image de couverture affichable : une adresse https, ou un chemin du
 * site (« /covers/x.jpg »). Tout le reste (javascript:, data:, //hôte…)
 * est écarté.
 */
export function coverSure(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const c = v.trim()
  if (c.length === 0 || c.length > 1000 || /\s/.test(c)) return null
  return /^https:\/\//.test(c) || /^\/[^/\\]/.test(c) ? c : null
}

/** Adresse absolue d'une couverture, pour un e-mail : les chemins du site sont préfixés par son adresse. */
export function coverAbsolue(cover: string | null | undefined, site: string | null | undefined): string | null {
  const c = coverSure(cover)
  if (!c) return null
  if (c.startsWith('https://')) return c
  return site && /^https:\/\//.test(site) ? `${site.replace(/\/+$/, '')}${c}` : null
}

export type StatutProposition = 'proposee' | 'retenue' | 'ecartee'
export const STATUTS_PROPOSITION: readonly StatutProposition[] = ['proposee', 'retenue', 'ecartee']

export interface Proposition {
  id: string
  company_id: string
  type: 'catalogue' | 'sur_mesure'
  catalogue_ref: string | null
  titre: string
  justification: string | null
  score: number
  /** `diagnostic` : calculée à partir des réponses d'un diagnostic IA (voir diagnostic-ia/propositions-diagnostic.ts). */
  origine: 'analyse' | 'manuelle' | 'diagnostic'
  statut: StatutProposition
  formation_id: string | null
  /** Détail rédigé par l'analyse : objectifs, format conseillé, public visé. */
  details: DetailsProposition | null
  decidee_le: string | null
  created_at: string
}

export interface DetailsProposition {
  objectifs: string[]
  format: string | null
  public: string | null
}

export const MIGRATION_PROPOSITIONS =
  'Appliquez les migrations 20261206120000_company_proposals.sql et 20261209120000_company_analyses.sql pour activer les propositions de formations.'
const ABSENT = new Set(['42P01', '42703', 'PGRST204', 'PGRST205'])
export const messagePropositions = (code: string | undefined) =>
  code && ABSENT.has(code) ? MIGRATION_PROPOSITIONS : 'Lecture ou enregistrement impossible. Réessayez dans un instant.'

const COLONNES = 'id, company_id, type, catalogue_ref, titre, justification, score, origine, statut, formation_id, details, decidee_le, created_at'

/** Relit le détail conservé d'une proposition ; null s'il est absent ou mal formé. */
export function lireDetails(v: unknown): DetailsProposition | null {
  if (!v || typeof v !== 'object') return null
  const d = v as Partial<DetailsProposition>
  const objectifs = Array.isArray(d.objectifs) ? d.objectifs.filter((o): o is string => typeof o === 'string' && o.trim() !== '').slice(0, 4) : []
  const format = typeof d.format === 'string' && d.format ? d.format : null
  const publicVise = typeof d.public === 'string' && d.public ? d.public : null
  return objectifs.length > 0 || format || publicVise ? { objectifs, format, public: publicVise } : null
}

/** Une formation sur mesure retenue reste « à créer » tant qu'aucune formation Academy ne lui est reliée. */
export const estACreer = (p: Pick<Proposition, 'type' | 'statut' | 'formation_id'>) =>
  p.type === 'sur_mesure' && p.statut === 'retenue' && !p.formation_id

/** Clé d'unicité d'une proposition dans une entreprise. */
export const cleProposition = (p: { type: string; catalogue_ref: string | null; titre: string }) =>
  p.catalogue_ref ? `ref:${p.catalogue_ref}` : `titre:${normaliser(p.titre)}`

/** Propositions d'une entreprise : retenues, puis proposées par score, puis écartées. */
export async function lirePropositions(admin: Admin, companyId: string): Promise<{ propositions: Proposition[]; erreur: string | null }> {
  const { data, error } = await admin.from('company_proposals').select(COLONNES).eq('company_id', companyId).limit(500)
  if (error) {
    console.error(`[entreprises] propositions illisibles (${error.code})`)
    return { propositions: [], erreur: messagePropositions(error.code) }
  }
  const rang: Record<StatutProposition, number> = { retenue: 0, proposee: 1, ecartee: 2 }
  const propositions = ((data ?? []) as Proposition[]).map((p) => ({ ...p, details: lireDetails(p.details) })).sort(
    (a, b) => rang[a.statut] - rang[b.statut] || b.score - a.score || a.titre.localeCompare(b.titre, 'fr'),
  )
  return { propositions, erreur: null }
}

/** Proposition issue d'une analyse (par IA ou par règles), prête à être enregistrée. */
export type PropositionAEnregistrer = PropositionCalculee & { formation_id?: string | null; details?: DetailsProposition | null }

export interface AnalyseConservee {
  synthese: string
  points_forts: string[]
  axes_de_progres: string[]
  origine: 'ia' | 'regles'
  modele: string | null
  sessions: number
  created_at: string
}

/** Dernière analyse d'une entreprise, ou null (aucune analyse, ou migration non appliquée). */
export async function lireDerniereAnalyse(admin: Admin, companyId: string): Promise<AnalyseConservee | null> {
  const { data, error } = await admin
    .from('company_analyses')
    .select('contenu, origine, modele, sessions, created_at')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) return null
  const l = data as { contenu: unknown; origine: string; modele: string | null; sessions: number; created_at: string }
  const c = (l.contenu && typeof l.contenu === 'object' ? l.contenu : {}) as Record<string, unknown>
  const textes = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 4) : [])
  if (typeof c.synthese !== 'string' || c.synthese.trim() === '') return null
  return {
    synthese: c.synthese,
    points_forts: textes(c.points_forts),
    axes_de_progres: textes(c.axes_de_progres),
    origine: l.origine === 'ia' ? 'ia' : 'regles',
    modele: l.modele,
    sessions: typeof l.sessions === 'number' ? l.sessions : 0,
    created_at: l.created_at,
  }
}

/** Conserve la synthèse d'une analyse (une ligne par analyse lancée). */
export async function conserverAnalyse(
  admin: Admin,
  analyse: { companyId: string; synthese: string; points_forts: string[]; axes_de_progres: string[]; origine: 'ia' | 'regles'; modele: string | null; sessions: number; userId: string },
): Promise<boolean> {
  const { error } = await admin.from('company_analyses').insert({
    company_id: analyse.companyId,
    contenu: { synthese: analyse.synthese, points_forts: analyse.points_forts, axes_de_progres: analyse.axes_de_progres },
    origine: analyse.origine,
    modele: analyse.modele,
    sessions: analyse.sessions,
    cree_par: analyse.userId,
  })
  if (error) console.error(`[entreprises] analyse non conservée (${error.code})`)
  return !error
}

/**
 * Enregistre le résultat d'une analyse sans écraser les décisions déjà
 * prises : une proposition nouvelle est ajoutée ; une proposition encore
 * « proposée » voit sa justification et son score mis à jour ; une
 * proposition retenue ou écartée n'est pas touchée.
 */
export async function enregistrerAnalyse(
  admin: Admin,
  companyId: string,
  calculees: PropositionAEnregistrer[],
  userId: string,
): Promise<{ ok: true; ajoutees: number; mises_a_jour: number; retirees: number } | { ok: false; code: string | undefined }> {
  const existantes = await admin.from('company_proposals').select('id, type, catalogue_ref, titre, statut, origine').eq('company_id', companyId)
  if (existantes.error) return { ok: false, code: existantes.error.code }
  type Courte = Pick<Proposition, 'id' | 'type' | 'catalogue_ref' | 'titre' | 'statut' | 'origine'>
  const parCle = new Map(((existantes.data ?? []) as Courte[]).map((p) => [cleProposition(p), p]))

  // Une nouvelle analyse remplace les suggestions de la précédente restées sans décision :
  // celles qu'elle ne reprend pas disparaissent. Les propositions retenues, écartées ou
  // ajoutées à la main ne sont jamais retirées.
  const reprises = new Set(calculees.map(cleProposition))
  const perimees = [...parCle.entries()]
    .filter(([cle, p]) => p.origine === 'analyse' && p.statut === 'proposee' && !reprises.has(cle))
    .map(([, p]) => p.id)
  let retirees = 0
  if (perimees.length > 0) {
    const { error } = await admin
      .from('company_proposals')
      .delete()
      .eq('company_id', companyId)
      .eq('origine', 'analyse')
      .eq('statut', 'proposee')
      .in('id', perimees)
    if (error) console.error(`[entreprises] anciennes suggestions non retirées (${error.code})`)
    else retirees = perimees.length
  }

  const nouvelles = calculees.filter((p) => !parCle.has(cleProposition(p)))
  if (nouvelles.length > 0) {
    const { error } = await admin.from('company_proposals').insert(
      nouvelles.map((p) => ({
        company_id: companyId, type: p.type, catalogue_ref: p.catalogue_ref, titre: p.titre.slice(0, 200),
        justification: p.justification, score: p.score, origine: 'analyse', cree_par: userId,
        formation_id: p.formation_id ?? null, details: p.details ?? null,
      })),
    )
    if (error) return { ok: false, code: error.code }
  }

  let misesAJour = 0
  for (const p of calculees) {
    const existante = parCle.get(cleProposition(p))
    if (!existante || existante.statut !== 'proposee') continue
    const { error } = await admin
      .from('company_proposals')
      .update({ justification: p.justification, score: p.score, details: p.details ?? null })
      .eq('id', existante.id)
      .eq('statut', 'proposee')
    if (!error) misesAJour++
  }
  return { ok: true, ajoutees: nouvelles.length, mises_a_jour: misesAJour, retirees }
}

export interface FormationLiable {
  id: string
  titre: string
  publiee: boolean
  /** La formation porte un code Studia Live : elle fait partie du catalogue que l'on propose. */
  studia_live: boolean
  /** Image de couverture (adresse https ou chemin du site), ou null. */
  cover: string | null
}

/**
 * Formations Academy : toutes peuvent être reliées à une proposition sur
 * mesure une fois créées ; seules celles qui portent un code Studia Live
 * sont proposées au catalogue.
 */
export async function lireFormationsLiables(admin: Admin): Promise<FormationLiable[]> {
  const { data, error } = await admin
    .from('formations')
    .select('id, titre, is_published, live_code, cover_image')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) console.error(`[entreprises] formations illisibles (${error.code})`)
  type Lue = { id: string; titre: string; is_published: boolean | null; live_code: string | null; cover_image: string | null }
  return ((data ?? []) as Lue[]).map((f) => ({
    id: f.id, titre: f.titre, publiee: f.is_published === true, studia_live: typeof f.live_code === 'string' && f.live_code.trim() !== '',
    cover: coverSure(f.cover_image),
  }))
}

export interface SurMesureACreer {
  id: string
  company_id: string
  entreprise: string
  titre: string
  justification: string | null
  decidee_le: string | null
}

/** File de l'admin : formations sur mesure retenues, encore à créer, la plus ancienne en tête. */
export async function lireSurMesureACreer(admin: Admin): Promise<SurMesureACreer[]> {
  const { data, error } = await admin
    .from('company_proposals')
    .select('id, company_id, titre, justification, decidee_le')
    .eq('type', 'sur_mesure')
    .eq('statut', 'retenue')
    .is('formation_id', null)
    .order('decidee_le', { ascending: true, nullsFirst: false })
    .limit(200)
  // Avant la migration, la table n'existe pas : la file est simplement vide.
  if (error || !data || data.length === 0) return []
  const lignes = data as Omit<SurMesureACreer, 'entreprise'>[]
  const entreprises = await admin.from('company_profiles').select('id, nom_entreprise').in('id', [...new Set(lignes.map((l) => l.company_id))])
  const noms = new Map(((entreprises.data ?? []) as { id: string; nom_entreprise: string }[]).map((e) => [e.id, e.nom_entreprise]))
  return lignes.map((l) => ({ ...l, entreprise: noms.get(l.company_id) ?? 'Entreprise' }))
}
