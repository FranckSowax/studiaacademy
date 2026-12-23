import { corpsJson, json, refusAgent } from '@/lib/prospection/agent-acces'
import { depotPourAgent } from '@/lib/formateur/depots-agent'
import { changerStatutDepot, lireDepot, lireDocuments, lireEvenements, noterEvenement, signerDocuments } from '@/lib/formateur/depots'
import { ActionAgentSchema } from '@/lib/formateur/depots-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LIENS_SECONDES = 900

type Contexte = { params: Promise<{ id: string }> }

async function ouvrir(request: Request, { params }: Contexte) {
  const refus = refusAgent(request)
  if (refus) return { reponse: refus }
  const { id } = await params
  if (!UUID.test(id)) return { reponse: json({ error: 'Dossier introuvable.' }, 404) }
  const admin = createAdminClient()
  const { depot, erreur } = await lireDepot(admin, { id })
  if (erreur) return { reponse: json({ error: erreur }, 500) }
  if (!depot) return { reponse: json({ error: 'Dossier introuvable.' }, 404) }
  return { admin, depot }
}

/** GET /api/agent/formateurs/<id> — le dossier, ses supports (liens de 15 minutes) et son historique. */
export async function GET(request: Request, contexte: Contexte) {
  const o = await ouvrir(request, contexte)
  if ('reponse' in o) return o.reponse
  const { admin, depot } = o
  const [{ documents, erreur }, historique] = await Promise.all([lireDocuments(admin, depot.id), lireEvenements(admin, depot.id)])
  if (erreur) return json({ error: erreur }, 500)
  const liens = await signerDocuments(admin, documents, LIENS_SECONDES)
  return json({
    depot: { ...depotPourAgent(depot), lien_support: depot.lien_support },
    documents: documents.map((d, i) => ({ nom: d.nom, taille: d.taille, url: liens[i] })),
    historique: historique.map(({ auteur, type, texte, created_at }) => ({ auteur, type, texte, le: created_at })),
  })
}

/**
 * POST /api/agent/formateurs/<id> — `{ note?, etude?: { avis, points_a_completer?, reponse_proposee? }, statut?: "etude" }`.
 * L'agent note et prépare ; il ne peut ni proposer un accord, ni refuser, ni
 * mettre en vente, ni envoyer un message.
 */
export async function POST(request: Request, contexte: Contexte) {
  const o = await ouvrir(request, contexte)
  if ('reponse' in o) return o.reponse
  const { admin, depot } = o
  const lu = ActionAgentSchema.safeParse(await corpsJson(request))
  if (!lu.success) {
    return json({ error: 'Corps attendu : { "note"?, "etude"?: { "avis", "points_a_completer"?, "reponse_proposee"? }, "statut"?: "etude" }.' }, 400)
  }
  const { note, etude, statut } = lu.data
  // WHY: rouvrir un refus ou annuler une proposition reste un geste d'admin.
  if (statut && depot.statut !== 'recu' && depot.statut !== 'etude') {
    return json({ error: 'Seul un dossier reçu peut passer en étude.' }, 409)
  }
  if (etude) {
    const { error } = await admin.from('formateur_depots').update({ etude }).eq('id', depot.id)
    if (error) return json({ error: 'Fiche d’étude non enregistrée.' }, 500)
  }
  if (note && !(await noterEvenement(admin, depot.id, { auteur: 'agent', type: 'note', texte: note }))) {
    return json({ error: 'Note non enregistrée.' }, 500)
  }
  if (statut && depot.statut === 'recu') {
    const r = await changerStatutDepot(admin, depot, 'etude', 'agent')
    if (!r.ok) return json({ error: r.error }, 409)
  }
  return json({ ok: true })
}
