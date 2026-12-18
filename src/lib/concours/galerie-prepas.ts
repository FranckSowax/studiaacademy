import type { SupabaseClient } from '@supabase/supabase-js'
import { FORMULES, estFormule } from './preparation'
import { prochaineEcheance, type Concours, type Echeance, type Formule } from './regles'

/**
 * Galerie des préparations concours (accueil, section « 01 · Formations en ligne ») :
 * une carte par fiche concours publiée qui a au moins une formation publiée rattachée,
 * avec la couverture de cette formation. La carte mène à la fiche /concours/<slug>,
 * seule page publique d'une préparation.
 */

/** Colonnes d'une formation rattachée, lues pour la galerie. */
export interface FormationPrepaGalerie {
  id: string
  titre: string
  sous_titre: string | null
  cover_image: string | null
  prix_fcfa: number | null
  formule_concours: string | null
  concours_id: string
}

export interface CartePrepa {
  id: string
  /** Lien vers /concours/<slug>. */
  slug: string
  titre: string
  sousTitre: string | null
  organisme: string
  /** Couverture de la formation Standard, sinon d'une autre formule, sinon l'affiche de la fiche. */
  cover: string | null
  /** Prix d'appel : prix de la fiche, sinon le plus bas des formations ; null s'il n'y en a pas. */
  prixDes: number | null
  /** Formules publiées, dans l'ordre Standard, Intensif, Commando. */
  formules: Formule[]
  echeance: Echeance
}

type FicheGalerie = Pick<
  Concours,
  | 'id'
  | 'slug'
  | 'intitule'
  | 'organisme'
  | 'prepa_titre'
  | 'prepa_prix_fcfa'
  | 'image_url'
  | 'image_type'
  | 'date_ouverture'
  | 'date_limite'
  | 'date_epreuve'
>

const formuleDe = (f: FormationPrepaGalerie): Formule => (estFormule(f.formule_concours) ? f.formule_concours : 'standard')
const texte = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)

/**
 * Construit les cartes, triées par échéance la plus proche (les fiches sans date à venir en dernier).
 *
 * @example
 * cartesPrepas([ficheTcf], [standardTcf], '2026-12-18')[0].slug // 'tcf-institut-francais-libreville'
 */
export function cartesPrepas(
  fiches: readonly FicheGalerie[],
  formations: readonly FormationPrepaGalerie[],
  aujourdHui: string,
): CartePrepa[] {
  const cartes = fiches.flatMap((c): CartePrepa[] => {
    const liees = formations.filter((f) => f.concours_id === c.id)
    if (liees.length === 0) return []
    const ordonnees = FORMULES.flatMap((formule) => liees.filter((f) => formuleDe(f) === formule))
    const principale = ordonnees[0]!
    const prixFormations = liees.map((f) => f.prix_fcfa).filter((p): p is number => typeof p === 'number' && p > 0)
    return [
      {
        id: c.id,
        slug: c.slug,
        titre: texte(c.prepa_titre) ?? texte(principale.titre) ?? `Préparer : ${c.intitule}`,
        sousTitre: texte(principale.sous_titre),
        organisme: c.organisme,
        cover:
          ordonnees.find((f) => texte(f.cover_image))?.cover_image ??
          (c.image_type === 'affiche' ? c.image_url : null),
        prixDes: c.prepa_prix_fcfa ?? (prixFormations.length ? Math.min(...prixFormations) : null),
        formules: [...new Set(ordonnees.map(formuleDe))],
        echeance: prochaineEcheance(c, aujourdHui),
      },
    ]
  })
  return cartes.sort((a, b) => (a.echeance.jours ?? Infinity) - (b.echeance.jours ?? Infinity))
}

/**
 * Lit les fiches publiées et leurs formations publiées rattachées.
 * Liste vide en cas d'erreur (colonnes absentes) : la galerie ne s'affiche pas.
 */
export async function lireCartesPrepas(db: SupabaseClient, aujourdHui: string): Promise<CartePrepa[]> {
  const { data: formations, error } = await db
    .from('formations')
    .select('id, titre, sous_titre, cover_image, prix_fcfa, formule_concours, concours_id')
    .eq('is_published', true)
    .not('concours_id', 'is', null)
    .order('ordre', { ascending: true })
  if (error || !formations?.length) return []
  const ids = [...new Set((formations as FormationPrepaGalerie[]).map((f) => f.concours_id))]
  const { data: fiches, error: e2 } = await db
    .from('concours')
    .select('id, slug, intitule, organisme, prepa_titre, prepa_prix_fcfa, image_url, image_type, date_ouverture, date_limite, date_epreuve')
    .eq('publie', true)
    .in('id', ids)
  if (e2 || !fiches) return []
  return cartesPrepas(fiches as FicheGalerie[], formations as FormationPrepaGalerie[], aujourdHui)
}
