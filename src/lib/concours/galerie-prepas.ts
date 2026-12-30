import type { SupabaseClient } from '@supabase/supabase-js'
import { dureesPrepa, FORMULES, estFormule } from './preparation'
import { lireConcoursPublies } from './service'
import { inscriptionSeule, prochaineEcheance, statutAffiche, trierCalendrier, type Concours, type Formule } from './regles'

/** Couvertures des préparations rattachées aux fiches concours, et choix des fiches de l'accueil. */

interface FormationCouverture {
  duree_estimee?: string | null
  cover_image: string | null
  formule_concours: string | null
  concours_id: string
}

const formuleDe = (f: Pick<FormationCouverture, 'formule_concours'>): Formule => (estFormule(f.formule_concours) ? f.formule_concours : 'standard')
const texte = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)

/** Formations d'une même fiche, dans l'ordre Standard, Intensif, Commando. */
function parFormule<T extends Pick<FormationCouverture, 'formule_concours'>>(liees: readonly T[]): T[] {
  return FORMULES.flatMap((formule) => liees.filter((f) => formuleDe(f) === formule))
}

/** Première couverture remplie, dans l'ordre des formules ; null s'il n'y en a aucune. */
function couvertureDe(liees: readonly Pick<FormationCouverture, 'cover_image' | 'formule_concours'>[]): string | null {
  return parFormule(liees).map((f) => texte(f.cover_image)).find(Boolean) ?? null
}

/** Ajoute à chaque fiche la couverture de sa préparation (null sans préparation illustrée, ou si la fiche n'en propose pas). */
export function avecCouvertures<T extends Pick<Concours, 'id' | 'offre'>>(
  fiches: readonly T[],
  formations: readonly FormationCouverture[],
): Array<T & { couverture_prepa: string | null }> {
  return fiches.map((c) => ({ ...c, couverture_prepa: inscriptionSeule(c) ? null : couvertureDe(formations.filter((f) => f.concours_id === c.id)) }))
}

/** Ajoute à chaque fiche les durées réelles de sa préparation : le prix annoncé suit alors la formule qui tient encore. */
export function avecDurees<T extends Pick<Concours, 'id'>>(
  fiches: readonly T[],
  formations: readonly Pick<FormationCouverture, 'concours_id' | 'formule_concours' | 'duree_estimee'>[],
): Array<T & Pick<Concours, 'durees_prepa'>> {
  return fiches.map((c) => ({
    ...c,
    durees_prepa: dureesPrepa(
      formations.filter((f) => f.concours_id === c.id).map((f) => ({ ...f, duree_estimee: f.duree_estimee ?? null })),
    ),
  }))
}

/** Fiches publiées avec les durées de leur préparation, pour la page /concours. */
export async function lireConcoursAvecDurees(db: SupabaseClient): Promise<Concours[] | null> {
  const [fiches, formations] = await Promise.all([lireConcoursPublies(db), lireFormationsRattachees(db)])
  return fiches && avecDurees(fiches, formations)
}

/** Formations publiées rattachées à une fiche ; vide si elles sont illisibles. */
async function lireFormationsRattachees(db: SupabaseClient): Promise<FormationCouverture[]> {
  const { data } = await db
    .from('formations')
    .select('cover_image, formule_concours, concours_id, duree_estimee')
    .eq('is_published', true)
    .not('concours_id', 'is', null)
    .order('ordre', { ascending: true })
  return (data ?? []) as FormationCouverture[]
}

/**
 * Fiches publiées avec la couverture de leur préparation, pour les cartes (accueil et calendrier).
 * Si les formations sont illisibles, les fiches s'affichent quand même, avec leur logo.
 */
export async function lireConcoursAvecCouvertures(db: SupabaseClient): Promise<Concours[] | null> {
  const [fiches, formations] = await Promise.all([lireConcoursPublies(db), lireFormationsRattachees(db)])
  return fiches && avecDurees(avecCouvertures(fiches, formations), formations)
}

/** Nombre de cartes de la section concours de l'accueil. */
export const MAX_CONCOURS_ACCUEIL = 12

/**
 * Fiches de l'accueil, dans l'ordre des dates (le même que /concours et que la frise) ; ensuite les fiches sans
 * date : celles mises en avant dans l'admin, puis celles dont la préparation est déjà prête.
 * WHY: cette section est la seule de l'accueil à montrer les préparations ; une prépa prête ne doit pas
 * passer après une fiche sans date ni préparation.
 *
 * @example
 * concoursAccueil(fiches, '2026-12-30')
 */
export function concoursAccueil(fiches: Concours[], aujourdHui: string, max = MAX_CONCOURS_ACCUEIL): Concours[] {
  const ouvertes = fiches.filter((c) => statutAffiche(c, aujourdHui) !== 'clos')
  const rang = (c: Concours) => (prochaineEcheance(c, aujourdHui).date ? 0 : c.mis_en_avant ? 1 : c.couverture_prepa ? 2 : 3)
  return trierCalendrier(ouvertes, aujourdHui).sort((a, b) => rang(a) - rang(b)).slice(0, max)
}
