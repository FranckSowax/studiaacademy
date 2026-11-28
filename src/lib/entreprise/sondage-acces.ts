import type { createAdminClient } from '@/lib/supabase/admin'
import { genererJeton } from './bilan-jeton'
import {
  compterVotes, construireContenuSondage, estDecisionClient, lireContenuSondage, type ContenuSondage, type DecisionClient,
  type ResultatsSondage,
} from './sondage'

/**
 * Accès aux décisions de la direction et aux sondages des équipes.
 *
 * Serveur uniquement, avec la clé de service. Les fonctions appelées par
 * les pages publiques ne reçoivent qu'un jeton ou des identifiants déjà
 * validés par le jeton du bilan : elles ne renvoient jamais autre chose
 * que la présentation d'une formation et des compteurs.
 */

type Admin = ReturnType<typeof createAdminClient>

const JETON = /^[A-Za-z0-9_-]{43}$/

/** État d'une formation proposée, vu par la direction et par l'admin. */
export interface EtatFormation {
  decision: DecisionClient | null
  decidee_le: string | null
  /** Jeton du sondage s'il a été ouvert, pour en redonner le lien. */
  sondage: string | null
  resultats: ResultatsSondage
}

const SANS_REPONSE: ResultatsSondage = { interesses: 0, pas_interesses: 0 }

/** État des formations demandées, par identifiant de proposition. */
export async function lireEtatFormations(admin: Admin, propositionIds: string[]): Promise<Record<string, EtatFormation>> {
  const ids = [...new Set(propositionIds)].filter(Boolean)
  if (ids.length === 0) return {}
  const [propositions, sondages] = await Promise.all([
    admin.from('company_proposals').select('id, decision_client, decision_client_le').in('id', ids),
    admin.from('company_surveys').select('id, proposition_id, jeton').in('proposition_id', ids),
  ])
  // Avant la migration, ces colonnes n'existent pas : aucune décision, aucun sondage.
  type Sondage = { id: string; proposition_id: string; jeton: string }
  const listeSondages = sondages.error ? [] : ((sondages.data ?? []) as Sondage[])
  const votes =
    listeSondages.length > 0
      ? await admin.from('company_survey_votes').select('survey_id, interesse').in('survey_id', listeSondages.map((s) => s.id)).limit(20_000)
      : { data: [] as { survey_id: string; interesse: boolean }[], error: null }
  const parSondage = new Map<string, { interesse: boolean }[]>()
  for (const v of (votes.data ?? []) as { survey_id: string; interesse: boolean }[]) {
    parSondage.set(v.survey_id, [...(parSondage.get(v.survey_id) ?? []), v])
  }
  const sondageDe = new Map(listeSondages.map((s) => [s.proposition_id, s]))

  const etats: Record<string, EtatFormation> = {}
  type Ligne = { id: string; decision_client: unknown; decision_client_le: string | null }
  for (const p of propositions.error ? [] : ((propositions.data ?? []) as Ligne[])) {
    const sondage = sondageDe.get(p.id)
    etats[p.id] = {
      decision: estDecisionClient(p.decision_client) ? p.decision_client : null,
      decidee_le: p.decision_client_le,
      sondage: sondage?.jeton ?? null,
      resultats: sondage ? compterVotes(parSondage.get(sondage.id) ?? []) : SANS_REPONSE,
    }
  }
  return etats
}

/**
 * Ouvre le sondage d'une formation proposée, ou renvoie celui qui existe
 * déjà. La présentation est figée à l'ouverture.
 */
export async function ouvrirSondage(
  admin: Admin,
  companyId: string,
  propositionId: string,
): Promise<{ ok: true; jeton: string } | { ok: false; code: string | undefined }> {
  const existant = await admin.from('company_surveys').select('jeton').eq('proposition_id', propositionId).maybeSingle()
  if (existant.error) return { ok: false, code: existant.error.code }
  if (existant.data) return { ok: true, jeton: (existant.data as { jeton: string }).jeton }

  const [proposition, entreprise] = await Promise.all([
    admin.from('company_proposals').select('id, titre, justification, details, formation_id').eq('id', propositionId).eq('company_id', companyId).maybeSingle(),
    admin.from('company_profiles').select('nom_entreprise').eq('id', companyId).maybeSingle(),
  ])
  type Proposition = { titre: string; justification: string | null; details: Record<string, unknown> | null; formation_id: string | null }
  const p = proposition.data as Proposition | null
  if (!p) return { ok: false, code: proposition.error?.code ?? 'introuvable' }

  const formation = p.formation_id
    ? await admin
        .from('formations')
        .select('titre, sous_titre, description, objectifs, duree_estimee, niveau, cover_image')
        .eq('id', p.formation_id)
        .maybeSingle()
    : { data: null }
  const contenu = construireContenuSondage({
    entreprise: (entreprise.data as { nom_entreprise: string } | null)?.nom_entreprise ?? '',
    proposition: p,
    formation: formation.data as Record<string, unknown> | null,
  })

  const jeton = genererJeton()
  const { error } = await admin.from('company_surveys').insert({ company_id: companyId, proposition_id: propositionId, jeton, contenu })
  if (error) {
    // Deux clics simultanés : le sondage vient d'être créé par l'autre.
    if (error.code === '23505') {
      const relu = await admin.from('company_surveys').select('jeton').eq('proposition_id', propositionId).maybeSingle()
      if (relu.data) return { ok: true, jeton: (relu.data as { jeton: string }).jeton }
    }
    return { ok: false, code: error.code }
  }
  return { ok: true, jeton }
}

/** Décompte des réponses d'un sondage. */
export async function lireResultatsSondage(admin: Admin, sondageId: string): Promise<ResultatsSondage> {
  const { data, error } = await admin.from('company_survey_votes').select('interesse').eq('survey_id', sondageId).limit(20_000)
  if (error) console.error(`[entreprises] votes illisibles (${error.code})`)
  return compterVotes((data ?? []) as { interesse: boolean }[])
}

/**
 * Sondage correspondant au jeton d'un lien, avec ses résultats, ou null
 * (jeton mal formé, inconnu, sondage fermé). Les résultats sont des
 * compteurs : ils s'affichent sur le lien partagé, sans aucune identité.
 */
export async function lireSondagePublic(
  admin: Admin,
  jeton: unknown,
): Promise<{ id: string; contenu: ContenuSondage; resultats: ResultatsSondage } | null> {
  if (typeof jeton !== 'string' || !JETON.test(jeton)) return null
  const { data, error } = await admin.from('company_surveys').select('id, contenu, ouvert').eq('jeton', jeton).maybeSingle()
  if (error) console.error(`[entreprises] sondage illisible (${error.code})`)
  const ligne = data as { id: string; contenu: unknown; ouvert: boolean } | null
  if (!ligne || !ligne.ouvert) return null
  const contenu = lireContenuSondage(ligne.contenu)
  return contenu ? { id: ligne.id, contenu, resultats: await lireResultatsSondage(admin, ligne.id) } : null
}
