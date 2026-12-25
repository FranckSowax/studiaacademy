import type { createAdminClient } from '@/lib/supabase/admin'
import type { Fiche } from './fiche'
import type { ReponseValidee } from './reponse'

type Admin = ReturnType<typeof createAdminClient>
const UNICITE_VIOLEE = '23505'
const TABLE = 'company_diagnostic_responses'

/**
 * Un essai d'enregistrement. `collision` : une autre insertion a pris la place entre la lecture
 * et l'insertion. `course` : le compteur d'envois a bougé entre la lecture et la mise à jour.
 */
type Essai = 'ok' | 'echec' | 'collision' | 'course'

async function tenterEnregistrement(admin: Admin, diagnosticId: string, r: ReponseValidee): Promise<Essai> {
  const valeurs = {
    departement_id: r.departement_id,
    departement_libre: r.departement_libre,
    contenu: r.contenu,
    total_heures: r.total_heures,
    incoherente: r.incoherente,
  }
  const { data: existante } = await admin
    .from(TABLE)
    .select('id, envois')
    .eq('diagnostic_id', diagnosticId)
    .eq('cid', r.cid)
    .eq('fonction_norm', r.fonction_norm)
    .maybeSingle()

  if (existante) {
    const ligne = existante as { id: string; envois: number }
    // WHY: lecture puis écriture ne sont pas atomiques. L'écriture n'a lieu que si le compteur
    // vaut encore la valeur lue ; sinon aucune ligne n'est touchée et l'essai est à rejouer.
    const { data, error } = await admin
      .from(TABLE)
      .update({ ...valeurs, envois: ligne.envois + 1, recue_le: new Date().toISOString() })
      .eq('id', ligne.id)
      .eq('envois', ligne.envois)
      .select('id')
    if (error) {
      console.error(`[diagnostic-ia] mise à jour d'une réponse impossible (${error.code})`)
      return 'echec'
    }
    return (data ?? []).length > 0 ? 'ok' : 'course'
  }

  const { error } = await admin.from(TABLE).insert({ diagnostic_id: diagnosticId, cid: r.cid, fonction_norm: r.fonction_norm, ...valeurs })
  if (!error) return 'ok'
  if (error.code === UNICITE_VIOLEE) return 'collision'
  console.error(`[diagnostic-ia] enregistrement d'une réponse impossible (${error.code})`)
  return 'echec'
}

/**
 * Enregistre une réponse. Même navigateur et même fonction : la réponse précédente est
 * remplacée et le compteur d'envois augmente. Renvoie faux si la base a refusé.
 * WHY: deux envois simultanés du même navigateur se croisent de deux façons (insertion en
 * double, compteur lu trop tôt) ; chacune est rejouée une fois, pas davantage.
 *
 * @example
 * if (!(await enregistrerReponse(admin, diagnostic.id, lu.reponse))) return erreur(503)
 */
export async function enregistrerReponse(admin: Admin, diagnosticId: string, r: ReponseValidee): Promise<boolean> {
  const rejouees = new Set<Essai>()
  for (;;) {
    const essai = await tenterEnregistrement(admin, diagnosticId, r)
    if (essai === 'ok') return true
    if (essai === 'echec') return false
    if (rejouees.has(essai)) {
      console.error(`[diagnostic-ia] enregistrement d'une réponse abandonné après rejeu (${essai})`)
      return false
    }
    rejouees.add(essai)
  }
}

export interface Avancement {
  total: number
  parDepartement: { id: string; label: string; effectif: number | null; reponses: number }[]
  /** Réponses « Autre » ou d'un département qui n'existe plus dans la fiche. */
  autres: number
  /** Vrai si la base n'a pas pu compter : tous les comptes sont alors à 0 et ne doivent pas être affichés. */
  indisponible: boolean
}

/** Nombre de réponses d'un questionnaire, pour un département ou en tout ; null si la base refuse. */
async function compter(admin: Admin, diagnosticId: string, departementId?: string): Promise<number | null> {
  let requete = admin.from(TABLE).select('id', { count: 'exact', head: true }).eq('diagnostic_id', diagnosticId)
  if (departementId !== undefined) requete = requete.eq('departement_id', departementId)
  const { count, error } = await requete
  if (error || typeof count !== 'number') {
    console.error(`[diagnostic-ia] comptage des réponses impossible (${error?.code ?? 'sans compte'})`)
    return null
  }
  return count
}

/**
 * Avancement d'un questionnaire : des comptes seulement, jamais une réponse.
 * WHY: les comptes sont faits par la base (un pour le total, un par département — 12 au plus),
 * aucune ligne ne revient. Si un seul comptage échoue, tout est déclaré indisponible : un zéro
 * affiché ferait croire au gérant que personne n'a répondu.
 *
 * @example
 * const avancement = await lireAvancement(admin, diagnostic.id, diagnostic.fiche.departements)
 * if (avancement.indisponible) afficher('Comptage momentanément indisponible.')
 */
export async function lireAvancement(admin: Admin, diagnosticId: string, departements: Fiche['departements']): Promise<Avancement> {
  const [total, ...parId] = await Promise.all([
    compter(admin, diagnosticId),
    ...departements.map((d) => compter(admin, diagnosticId, d.id)),
  ])
  const indisponible = total === null || parId.some((n) => n === null)
  const parDepartement = departements.map((d, i) => ({
    id: d.id,
    label: d.label,
    effectif: d.effectif,
    reponses: indisponible ? 0 : (parId[i] ?? 0),
  }))
  if (indisponible) return { total: 0, parDepartement, autres: 0, indisponible: true }
  const connues = parDepartement.reduce((s, d) => s + d.reponses, 0)
  // Les comptages ne sont pas simultanés : une réponse arrivée entre deux ne doit pas donner un nombre négatif.
  return { total, parDepartement, autres: Math.max(0, total - connues), indisponible: false }
}
