import type { createAdminClient } from '@/lib/supabase/admin'
import type { Fiche } from './fiche'
import type { ReponseValidee } from './reponse'

type Admin = ReturnType<typeof createAdminClient>
const UNICITE_VIOLEE = '23505'

/**
 * Enregistre une réponse. Même navigateur et même fonction : la réponse précédente est
 * remplacée et le compteur d'envois augmente. Renvoie faux si la base a refusé.
 *
 * @example
 * if (!(await enregistrerReponse(admin, diagnostic.id, lu.reponse))) return erreur(503)
 */
export async function enregistrerReponse(admin: Admin, diagnosticId: string, r: ReponseValidee, rejeu = false): Promise<boolean> {
  const valeurs = {
    departement_id: r.departement_id,
    departement_libre: r.departement_libre,
    contenu: r.contenu,
    total_heures: r.total_heures,
    incoherente: r.incoherente,
  }
  const { data: existante } = await admin
    .from('company_diagnostic_responses')
    .select('id, envois')
    .eq('diagnostic_id', diagnosticId)
    .eq('cid', r.cid)
    .eq('fonction_norm', r.fonction_norm)
    .maybeSingle()

  if (existante) {
    const ligne = existante as { id: string; envois: number }
    const { error } = await admin
      .from('company_diagnostic_responses')
      .update({ ...valeurs, envois: (ligne.envois ?? 1) + 1, recue_le: new Date().toISOString() })
      .eq('id', ligne.id)
    if (error) console.error(`[diagnostic-ia] mise à jour d'une réponse impossible (${error.code})`)
    return !error
  }

  const { error } = await admin
    .from('company_diagnostic_responses')
    .insert({ diagnostic_id: diagnosticId, cid: r.cid, fonction_norm: r.fonction_norm, ...valeurs })
  if (!error) return true
  // WHY: deux envois simultanés du même navigateur ; le second repasse en mise à jour, une seule fois.
  if (error.code === UNICITE_VIOLEE && !rejeu) return enregistrerReponse(admin, diagnosticId, r, true)
  console.error(`[diagnostic-ia] enregistrement d'une réponse impossible (${error.code})`)
  return false
}

export interface Avancement {
  total: number
  parDepartement: { id: string; label: string; effectif: number; reponses: number }[]
  /** Réponses « Autre » ou d'un département qui n'existe plus dans la fiche. */
  autres: number
}

/** Nombre de réponses par département, face à l'effectif visé. */
export function calculerAvancement(departementsDesReponses: string[], departements: Fiche['departements']): Avancement {
  const parDepartement = departements.map((d) => ({
    id: d.id,
    label: d.label,
    effectif: d.effectif,
    reponses: departementsDesReponses.filter((x) => x === d.id).length,
  }))
  const connues = parDepartement.reduce((s, d) => s + d.reponses, 0)
  return { total: departementsDesReponses.length, parDepartement, autres: departementsDesReponses.length - connues }
}

/** Avancement d'un questionnaire : des comptes seulement, jamais une réponse. */
export async function lireAvancement(admin: Admin, diagnosticId: string, departements: Fiche['departements']): Promise<Avancement> {
  const { data } = await admin
    .from('company_diagnostic_responses')
    .select('departement_id')
    .eq('diagnostic_id', diagnosticId)
    .limit(5000)
  return calculerAvancement(((data ?? []) as { departement_id: string }[]).map((l) => l.departement_id), departements)
}
