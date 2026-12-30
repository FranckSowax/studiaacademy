'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { ImageConcoursError, importerImageConcours, retirerImageConcours } from './images'
import {
  IMAGE_TYPES,
  lecteurVideo,
  type NouvelleFiche,
  NouvelleFicheSchema,
  type Offre,
  OFFRES,
  slugifier,
  STATUTS,
  STATUTS_INSCRIPTION,
  type Statut,
  type StatutInscription,
} from './regles'

/** Gestes de l'équipe sur le calendrier des concours (/admin/concours). Chaque action commence par requireAdmin(). */

type Resultat = { ok: true } | { ok: false; error: string }
const INVALIDE: Resultat = { ok: false, error: 'Demande invalide.' }
const IMPOSSIBLE: Resultat = {
  ok: false,
  error: 'Enregistrement impossible. Rechargez la page.',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function revalider() {
  revalidatePath('/admin/concours')
  revalidatePath('/concours', 'layout')
  revalidatePath('/')
}

async function majConcours(id: string, champs: Record<string, unknown>): Promise<Resultat> {
  await requireAdmin()
  if (!UUID.test(id)) return INVALIDE
  const { error } = await createAdminClient()
    .from('concours')
    .update({ ...champs, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (offreAbsente(error?.code)) return SANS_OFFRE
  if (error) return IMPOSSIBLE
  revalider()
  return { ok: true }
}

/** Publie ou retire une fiche du site. */
export async function publierConcours(id: string, publie: boolean): Promise<Resultat> {
  return majConcours(id, { publie: !!publie })
}

/** Met une fiche en avant sur l’accueil, parmi les fiches sans date. */
export async function mettreEnAvant(id: string, misEnAvant: boolean): Promise<Resultat> {
  return majConcours(id, { mis_en_avant: !!misEnAvant })
}

const SANS_OFFRE: Resultat = { ok: false, error: 'Appliquez d’abord la migration 20270113120000_concours_offre.sql.' }
/** Colonne `offre` absente de la base (42703 en lecture, PGRST204 en écriture). */
const offreAbsente = (code?: string) => code === '42703' || code === 'PGRST204'

/** Crée une fiche en brouillon ; l'offre (préparation, ou aide à l'inscription seule) se choisit ici. */
export async function creerConcours(saisie: NouvelleFiche): Promise<Resultat & { id?: string }> {
  await requireAdmin()
  const p = NouvelleFicheSchema.safeParse(saisie)
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Fiche invalide.' }
  const slug = slugifier(p.data.intitule)
  if (!slug) return { ok: false, error: 'Le nom doit contenir des lettres ou des chiffres.' }
  const { data, error } = await createAdminClient()
    .from('concours')
    .insert({ ...p.data, slug, statut: p.data.date_limite ? 'ouvert' : 'a_confirmer', source: 'equipe', publie: false })
    .select('id')
    .single()
  if (error?.code === '23505') return { ok: false, error: 'Une fiche porte déjà ce nom.' }
  if (offreAbsente(error?.code)) return SANS_OFFRE
  if (error || !data) return IMPOSSIBLE
  revalider()
  return { ok: true, id: data.id as string }
}

export interface ChampsModifiables {
  /** Absente si la base n'a pas encore la colonne : elle n'est alors pas écrite. */
  offre?: Offre | null
  statut: Statut
  date_ouverture: string | null
  date_limite: string | null
  date_epreuve: string | null
  dates_note: string | null
  prepa_titre: string | null
  prepa_prix_fcfa: number | null
  prepa_video_url: string | null
  notes_internes: string | null
}

const dateOk = (v: string | null) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v)
const txt = (v: string | null, max: number) => (v && v.trim() ? v.trim().slice(0, max) : null)

/** Corrige les dates, le statut, le titre et le prix de la préparation d'une fiche. */
export async function modifierConcours(id: string, c: ChampsModifiables): Promise<Resultat> {
  if (!(STATUTS as readonly string[]).includes(c.statut)) return INVALIDE
  if (c.offre && !(OFFRES as readonly string[]).includes(c.offre)) return INVALIDE
  if (![c.date_ouverture, c.date_limite, c.date_epreuve].every(dateOk)) return INVALIDE
  const prix = c.prepa_prix_fcfa
  if (prix !== null && (!Number.isInteger(prix) || prix < 0 || prix > 50_000_000)) return INVALIDE
  const video = txt(c.prepa_video_url, 500)
  if (video && !lecteurVideo(video)) return { ok: false, error: 'Vidéo : lien YouTube, Vimeo ou fichier .mp4/.webm en https attendu.' }
  return majConcours(id, {
    ...(c.offre ? { offre: c.offre } : {}),
    statut: c.statut,
    date_ouverture: c.date_ouverture,
    date_limite: c.date_limite,
    date_epreuve: c.date_epreuve,
    dates_note: txt(c.dates_note, 300),
    prepa_titre: txt(c.prepa_titre, 160),
    prepa_prix_fcfa: prix,
    prepa_video_url: video,
    notes_internes: txt(c.notes_internes, 1000),
  })
}

/** Enregistre les contacts des centres d'examen d'une fiche. Ils ne s'affichent que dans l'admin. */
export async function enregistrerContacts(id: string, contacts: string): Promise<Resultat> {
  await requireAdmin()
  if (!UUID.test(id)) return INVALIDE
  if (contacts.trim().length > 10_000) return { ok: false, error: 'Contacts : 10 000 caractères au maximum.' }
  const { error } = await createAdminClient()
    .from('concours')
    .update({ contacts_internes: txt(contacts, 10_000) })
    .eq('id', id)
  if (error) return IMPOSSIBLE
  revalidatePath('/admin/concours')
  return { ok: true }
}

/** Fait avancer une demande reçue du site et note le suivi. */
export async function suivreDemande(id: string, statut: StatutInscription, notes: string | null): Promise<Resultat> {
  await requireAdmin()
  if (!UUID.test(id) || !(STATUTS_INSCRIPTION as readonly string[]).includes(statut)) return INVALIDE
  const { error } = await createAdminClient()
    .from('concours_inscriptions')
    .update({
      statut,
      notes: txt(notes, 2000),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (error) return IMPOSSIBLE
  revalidatePath('/admin/concours')
  return { ok: true }
}

/** Attache une affiche ou un logo depuis son URL (copié dans le stockage du site). */
export async function attacherImage(id: string, url: string, type: string, page?: string): Promise<Resultat> {
  await requireAdmin()
  if (!UUID.test(id) || !(IMAGE_TYPES as readonly string[]).includes(type)) return INVALIDE
  const db = createAdminClient()
  const { data } = await db.from('concours').select('id, slug, image_origine').eq('id', id).single()
  if (!data) return INVALIDE
  try {
    await importerImageConcours(db, data as { id: string; slug: string; image_origine: string | null }, {
      url,
      type: type as 'affiche' | 'logo',
      page: page?.trim() || null,
    })
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ImageConcoursError ? e.message : 'Import impossible.',
    }
  }
  revalider()
  return { ok: true }
}

/** Retire l'image d'une fiche. */
export async function retirerImage(id: string): Promise<Resultat> {
  await requireAdmin()
  if (!UUID.test(id)) return INVALIDE
  if (!(await retirerImageConcours(createAdminClient(), id))) return IMPOSSIBLE
  revalider()
  return { ok: true }
}

/** Met la même vidéo de présentation sur toutes les fiches qui ont une préparation. */
export async function videoPourToutes(url: string): Promise<Resultat> {
  await requireAdmin()
  const video = txt(url, 500)
  if (!video || !lecteurVideo(video)) return { ok: false, error: 'Vidéo : lien YouTube, Vimeo ou fichier .mp4/.webm en https attendu.' }
  const { error } = await createAdminClient()
    .from('concours')
    .update({ prepa_video_url: video, updated_at: new Date().toISOString() })
    .not('prepa_titre', 'is', null)
  if (error) return IMPOSSIBLE
  revalider()
  return { ok: true }
}
