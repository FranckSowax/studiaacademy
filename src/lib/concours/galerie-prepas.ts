import type { SupabaseClient } from '@supabase/supabase-js'
import { FORMULES, estFormule } from './preparation'
import { lireConcoursPublies } from './service'
import {
  categorieDe,
  formuleDeGrille,
  parcoursConseille,
  prixDemande,
  prochaineEcheance,
  type Concours,
  type Echeance,
  type Formule,
} from './regles'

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
  /** Prix annoncé, le même que dans le formulaire de la fiche ; null s'il n'y en a pas. */
  prix: number | null
  /** Formule conseillée à laquelle correspond `prix` ; null pour un prix unique (recrutement) ou un prix d'appel. */
  formulePrix: Formule | null
  /** Vrai si d'autres formules coûtent plus cher : le prix s'affiche précédé de « dès ». */
  prixAPartirDe: boolean
  /** Formules publiées, dans l'ordre Standard, Intensif, Commando. */
  formules: Formule[]
  echeance: Echeance
}

type FicheGalerie = Pick<
  Concours,
  | 'id'
  | 'slug'
  | 'famille'
  | 'statut'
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

const formuleDe = (f: Pick<FormationPrepaGalerie, 'formule_concours'>): Formule => (estFormule(f.formule_concours) ? f.formule_concours : 'standard')
const texte = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)

type FormationCouverture = Pick<FormationPrepaGalerie, 'cover_image' | 'formule_concours' | 'concours_id'>

/** Formations d'une même fiche, dans l'ordre Standard, Intensif, Commando. */
function parFormule<T extends Pick<FormationPrepaGalerie, 'formule_concours'>>(liees: readonly T[]): T[] {
  return FORMULES.flatMap((formule) => liees.filter((f) => formuleDe(f) === formule))
}

/** Première couverture remplie, dans l'ordre des formules ; null s'il n'y en a aucune. */
function couvertureDe(liees: readonly Pick<FormationPrepaGalerie, 'cover_image' | 'formule_concours'>[]): string | null {
  return parFormule(liees).map((f) => texte(f.cover_image)).find(Boolean) ?? null
}

/** Ajoute à chaque fiche la couverture de sa préparation (null sans préparation illustrée). */
export function avecCouvertures<T extends Pick<Concours, 'id'>>(
  fiches: readonly T[],
  formations: readonly FormationCouverture[],
): Array<T & { couverture_prepa: string | null }> {
  return fiches.map((c) => ({ ...c, couverture_prepa: couvertureDe(formations.filter((f) => f.concours_id === c.id)) }))
}

/**
 * Fiches publiées avec la couverture de leur préparation, pour les cartes (accueil et calendrier).
 * Si les formations sont illisibles, les fiches s'affichent quand même, avec leur logo.
 */
export async function lireConcoursAvecCouvertures(db: SupabaseClient): Promise<Concours[] | null> {
  const [fiches, { data: formations }] = await Promise.all([
    lireConcoursPublies(db),
    db
      .from('formations')
      .select('cover_image, formule_concours, concours_id')
      .eq('is_published', true)
      .not('concours_id', 'is', null)
      .order('ordre', { ascending: true }),
  ])
  return fiches && avecCouvertures(fiches, (formations ?? []) as FormationCouverture[])
}

/**
 * Prix d'une carte, avec les règles du formulaire de la fiche.
 * WHY: la carte annonçait le prix Standard partout ; un recrutement (prix unique) ou une épreuve
 * proche (Intensif, Commando) affichait donc un autre prix que sa fiche.
 */
function prixCarte(
  c: FicheGalerie,
  liees: readonly FormationPrepaGalerie[],
  aujourdHui: string,
): Pick<CartePrepa, 'prix' | 'formulePrix' | 'prixAPartirDe'> {
  const categorie = categorieDe(c.famille)
  if (categorie === 'recrutement') {
    return { prix: prixDemande(c.prepa_prix_fcfa, 'standard', 'preparation', categorie), formulePrix: null, prixAPartirDe: false }
  }
  if (c.prepa_prix_fcfa !== null) {
    const parcours = parcoursConseille(c, aujourdHui)
    const formulePrix = formuleDeGrille(parcours) as Formule
    return {
      prix: prixDemande(c.prepa_prix_fcfa, parcours, 'preparation', categorie),
      formulePrix,
      prixAPartirDe: formulePrix === 'standard',
    }
  }
  const prix = liees.map((f) => f.prix_fcfa).filter((p): p is number => typeof p === 'number' && p > 0)
  return { prix: prix.length ? Math.min(...prix) : null, formulePrix: null, prixAPartirDe: true }
}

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
    const ordonnees = parFormule(liees)
    const principale = ordonnees[0]!
    return [
      {
        id: c.id,
        slug: c.slug,
        titre: texte(c.prepa_titre) ?? texte(principale.titre) ?? `Préparer : ${c.intitule}`,
        sousTitre: texte(principale.sous_titre),
        organisme: c.organisme,
        cover:
          couvertureDe(liees) ??
          (c.image_type === 'affiche' ? c.image_url : null),
        ...prixCarte(c, liees, aujourdHui),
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
    .select('id, slug, famille, statut, intitule, organisme, prepa_titre, prepa_prix_fcfa, image_url, image_type, date_ouverture, date_limite, date_epreuve')
    .eq('publie', true)
    .in('id', ids)
  if (e2 || !fiches) return []
  return cartesPrepas(fiches as FicheGalerie[], formations as FormationPrepaGalerie[], aujourdHui)
}
