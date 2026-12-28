import { aujourdhuiLibreville } from '@/lib/concours/regles'
import { lireDossiers, lireModeEnvoi } from '@/lib/concours/suivi'
import { datesDossier, etapeDossier } from '@/lib/concours/suivi-regles'
import { json, refusAgent } from '@/lib/prospection/agent-acces'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/agent/concours/suivi — état des dossiers des candidats inscrits, pour Cléo.
 * Sans nom, numéro ni lien personnel : l'agent repère les dossiers en retard et les
 * dates à chercher, l'équipe ouvre le dossier dans l'admin.
 */
export async function GET(request: Request) {
  const refus = refusAgent(request)
  if (refus) return refus
  const db = createAdminClient()
  const [{ dossiers, erreur }, envoi] = await Promise.all([lireDossiers(db), lireModeEnvoi(db)])
  if (erreur) return json({ error: erreur }, 503)
  const aujourdHui = aujourdhuiLibreville()
  return json({
    envoi,
    dossiers: dossiers
      .filter((d) => !d.arrete)
      .map((d) => ({
        id: d.id,
        ref_agent: d.concours.ref_agent,
        concours: d.concours.intitule,
        ouvert_le: d.created_at,
        etape: etapeDossier(d, aujourdHui),
        dates: datesDossier(d, aujourdHui),
        conditions: d.conditions_avis,
        profil_renseigne: !!d.conditions_lues_le,
        pieces: Object.fromEntries(['a_fournir', 'recue', 'validee', 'a_refaire'].map((s) => [s, d.pieces.filter((p) => p.statut === s).length])),
        rdv_a_confirmer: !!d.rdv_souhait && !d.rdv_le,
        messages_a_valider: d.messages.filter((m) => m.statut === 'a_valider').length,
        messages_en_echec: d.messages.filter((m) => m.statut === 'echec').length,
      })),
  })
}
