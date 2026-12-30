import type { SupabaseClient } from '@supabase/supabase-js'
import { importerImageConcours, ImageConcoursError } from './images'
import { type Concours, type FicheAgent, FicheAgentSchema, type StatutInscription } from './regles'

/**
 * Accès en base du calendrier des concours (clé service : RLS sans politique).
 * Toutes les fonctions renvoient null en cas d'erreur de lecture : la page affiche alors
 * un message plutôt que de planter (ex. migration pas encore appliquée).
 */

// WHY: `etapes` (s'inscrire étape par étape) est un service vendu : jamais dans les colonnes
// publiques, sinon le texte part dans le code des pages même sans être affiché.
// Lecture réservée aux payeurs : lireEtapesPayees (acces-prepa.ts).
const COLONNES_PUBLIQUES =
  'id, slug, famille, zone, intitule, organisme, resume, nationalites, conditions, epreuves, inscription_mode, ' +
  'date_ouverture, date_limite, date_epreuve, dates_note, statut, frais, pieces, pieges, url_officielle, ' +
  'fiabilite, date_verif, prepa_titre, prepa_description, prepa_prix_fcfa, priorite, mis_en_avant, image_url, image_type, prepa_video_url'

/**
 * Lit les fiches avec leur `offre` ; sans elle si la colonne n'existe pas encore.
 * WHY: la migration s'applique à la main après la mise en ligne ; entre les deux, le site doit rester debout.
 */
export async function lireAvecOffre<R extends { error: { code?: string } | null }>(lire: (offre: ', offre' | '') => PromiseLike<R>): Promise<R> {
  const r = await lire(', offre')
  return r.error?.code === '42703' ? lire('') : r
}

export interface ConcoursAdmin extends Concours {
  etapes: string[]
  ref_agent: string | null
  publie: boolean
  source: 'agent' | 'equipe'
  notes_internes: string | null
  source_secondaire: string | null
  image_page: string | null
  updated_at: string
  inscriptions: number
}

export interface InscriptionConcours {
  id: string
  concours_id: string
  concours_intitule: string
  concours_slug: string
  nom: string
  telephone: string
  email: string | null
  pays: string | null
  niveau: string | null
  besoin: 'preparation' | 'inscription' | 'les_deux'
  parcours: string | null
  prix_fcfa: number | null
  message: string | null
  statut: StatutInscription
  notes: string | null
  created_at: string
}

/** Fiches publiées sur le site. */
export async function lireConcoursPublies(db: SupabaseClient): Promise<Concours[] | null> {
  const { data, error } = await lireAvecOffre((offre) => db.from('concours').select(`${COLONNES_PUBLIQUES}${offre}`).eq('publie', true))
  if (error) return null
  return (data ?? []) as unknown as Concours[]
}

/** Une fiche publiée, par son slug. */
export async function lireConcoursPublie(db: SupabaseClient, slug: string): Promise<Concours | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null
  const { data, error } = await lireAvecOffre((offre) =>
    db.from('concours').select(`${COLONNES_PUBLIQUES}${offre}`).eq('slug', slug).eq('publie', true).maybeSingle(),
  )
  if (error || !data) return null
  return data as unknown as Concours
}

/** Toutes les fiches (brouillons compris) avec le nombre de demandes, pour l'admin. */
export async function lireTousConcours(db: SupabaseClient): Promise<ConcoursAdmin[] | null> {
  const { data, error } = await lireAvecOffre((offre) =>
    db
      .from('concours')
      .select(
        `${COLONNES_PUBLIQUES}${offre}, etapes, ref_agent, publie, source, notes_internes, source_secondaire, image_page, updated_at, concours_inscriptions(count)`,
      ),
  )
  if (error) return null
  return ((data ?? []) as unknown as Array<ConcoursAdmin & { concours_inscriptions: Array<{ count: number }> }>).map(
    ({ concours_inscriptions, ...c }) => ({
      ...c,
      inscriptions: concours_inscriptions?.[0]?.count ?? 0,
    }),
  )
}

/**
 * Contacts des centres d'examen, par identifiant de fiche. Admin seulement.
 *
 * WHY: lus à part, et non dans lireTousConcours, qui alimente aussi l'API de l'agent. Tant que la
 * migration 20270108120000 n'est pas appliquée, la page d'admin s'ouvre quand même.
 */
export async function lireContactsInternes(db: SupabaseClient): Promise<Record<string, string>> {
  const { data, error } = await db.from('concours').select('id, contacts_internes').not('contacts_internes', 'is', null)
  if (error) return {}
  return Object.fromEntries(((data ?? []) as Array<{ id: string; contacts_internes: string }>).map((c) => [c.id, c.contacts_internes]))
}

/** Demandes reçues du site, les plus récentes d'abord. */
export async function lireInscriptions(db: SupabaseClient, limite = 300): Promise<InscriptionConcours[] | null> {
  const { data, error } = await db
    .from('concours_inscriptions')
    .select(
      'id, concours_id, nom, telephone, email, pays, niveau, besoin, parcours, prix_fcfa, message, statut, notes, created_at, concours(intitule, slug)',
    )
    .order('created_at', { ascending: false })
    .limit(limite)
  if (error) return null
  return (
    (data ?? []) as unknown as Array<
      Omit<InscriptionConcours, 'concours_intitule' | 'concours_slug'> & {
        concours: { intitule: string; slug: string } | null
      }
    >
  ).map(({ concours, ...i }) => ({
    ...i,
    concours_intitule: concours?.intitule ?? '—',
    concours_slug: concours?.slug ?? '',
  }))
}

export interface ResultatLot {
  enregistrees: Array<{
    ref_agent: string
    id: string
    slug: string
    nouvelle: boolean
    image?: 'importee' | 'inchangee' | string
  }>
  refusees: Array<{ index: number; ref_agent?: string; erreur: string }>
}

/**
 * Enregistre un lot de fiches de l'agent, clé `ref_agent`. Une nouvelle fiche arrive en
 * brouillon (non publiée) ; une mise à jour garde les choix de l'équipe (publiée, mise en avant, offre).
 */
export async function enregistrerFichesAgent(db: SupabaseClient, fiches: unknown[]): Promise<ResultatLot> {
  const res: ResultatLot = { enregistrees: [], refusees: [] }
  const valides: Array<{ index: number; fiche: FicheAgent }> = []
  fiches.forEach((brute, index) => {
    const p = FicheAgentSchema.safeParse(brute)
    if (p.success) valides.push({ index, fiche: p.data })
    else {
      const ref = (brute as { ref_agent?: unknown } | null)?.ref_agent
      const issue = p.error.issues[0]
      res.refusees.push({
        index,
        ref_agent: typeof ref === 'string' ? ref : undefined,
        erreur: issue ? `${issue.path.join('.') || 'fiche'} : ${issue.message}` : 'Fiche invalide',
      })
    }
  })
  if (!valides.length) return res

  const refs = valides.map((v) => v.fiche.ref_agent)
  const { data: existantes } = await db.from('concours').select('id, ref_agent, slug, image_origine').in('ref_agent', refs)
  const parRef = new Map(
    (existantes ?? []).map((e: { id: string; ref_agent: string; slug: string; image_origine: string | null }) => [e.ref_agent, e]),
  )

  for (const { index, fiche } of valides) {
    const existante = parRef.get(fiche.ref_agent)
    const { image, offre, ...champs } = fiche
    const ligne = {
      ...champs,
      // WHY: le slug d'une fiche déjà publiée ne change pas, sinon les liens partagés cassent.
      slug: existante?.slug ?? fiche.slug,
      date_ouverture: fiche.date_ouverture ?? null,
      date_limite: fiche.date_limite ?? null,
      date_epreuve: fiche.date_epreuve ?? null,
      source_secondaire: fiche.source_secondaire ?? null,
      source: 'agent' as const,
      updated_at: new Date().toISOString(),
    }
    const requete = existante
      ? db.from('concours').update(ligne).eq('id', existante.id).select('id, slug').single()
      : db
          .from('concours')
          .insert({ ...ligne, ...(offre ? { offre } : {}), publie: false })
          .select('id, slug')
          .single()
    const { data, error } = await requete
    if (error || !data) {
      const doublon = error?.code === '23505'
      res.refusees.push({
        index,
        ref_agent: fiche.ref_agent,
        erreur: doublon ? `slug « ${ligne.slug} » déjà pris par une autre fiche : envoyer un slug` : 'Enregistrement impossible',
      })
      continue
    }
    const d = data as { id: string; slug: string }
    let etatImage: 'importee' | 'inchangee' | string | undefined
    if (image) {
      try {
        const r = await importerImageConcours(db, { id: d.id, slug: d.slug, image_origine: existante?.image_origine }, image)
        etatImage = r.deja ? 'inchangee' : 'importee'
      } catch (e) {
        // WHY: une image refusée ne doit pas faire perdre la fiche ; l'agent lit l'erreur et réessaie.
        etatImage = `refusée : ${e instanceof ImageConcoursError ? e.message : 'erreur inconnue'}`
      }
    }
    res.enregistrees.push({
      ref_agent: fiche.ref_agent,
      id: d.id,
      slug: d.slug,
      nouvelle: !existante,
      ...(etatImage ? { image: etatImage } : {}),
    })
  }
  return res
}
