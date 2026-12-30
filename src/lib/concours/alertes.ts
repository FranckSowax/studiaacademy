// ============================================
// Alertes « date publiée » — lectures, écritures et passage horaire (service_role)
// ============================================
// L'appelant a vérifié les droits : session du visiteur, requireAdmin(), clé des
// agents ou secret des tâches planifiées. Jamais de numéro dans les journaux.

import type { SupabaseClient } from '@supabase/supabase-js'
import { getAppConfig } from '@/lib/config/app-config'
import { sendSiteFollowUp } from '@/lib/inbox/site-request'
import { dateAnnoncable, messageDatePubliee, VerificationSchema } from './alertes-regles'
import { aujourdhuiLibreville, type Concours } from './regles'
import { heureEnvoi } from './suivi-regles'

export interface EtatAlerte {
  /** Faux tant que la migration 20270114120000 n'est pas appliquée : la page garde le lien WhatsApp. */
  disponible: boolean
  /** Numéro inscrit à l'alerte ; null si la personne n'est pas inscrite. */
  inscrit: string | null
  /** Numéro du compte, proposé dans le formulaire. */
  telephoneCompte: string | null
}

/** Alerte du visiteur sur une fiche. Sans compte, dit seulement si le service est disponible. */
export async function lireAlerte(db: SupabaseClient, concoursId: string, userId: string | null): Promise<EtatAlerte> {
  if (!userId) {
    const { error } = await db.from('concours_alertes').select('id').limit(1)
    return { disponible: !error, inscrit: null, telephoneCompte: null }
  }
  const [alerte, profil] = await Promise.all([
    db.from('concours_alertes').select('telephone, statut').eq('concours_id', concoursId).eq('user_id', userId).maybeSingle(),
    db.from('profiles').select('phone').eq('id', userId).maybeSingle(),
  ])
  const a = alerte.data as { telephone: string; statut: string } | null
  return {
    disponible: !alerte.error,
    inscrit: a?.statut === 'en_attente' ? a.telephone : null,
    telephoneCompte: a?.telephone ?? (profil.data as { phone: string | null } | null)?.phone ?? null,
  }
}

export interface CompteAlertes {
  attente: number
  echecs: number
}

/** Nombre de personnes à prévenir et d'envois échoués, par fiche. Vide avant la migration. */
export async function compterAlertes(db: SupabaseClient): Promise<Record<string, CompteAlertes>> {
  const lire = (statut: string) => db.from('concours').select('id, concours_alertes!inner(count)').eq('concours_alertes.statut', statut)
  const [attente, echecs] = await Promise.all([lire('en_attente'), lire('echec')])
  const r: Record<string, CompteAlertes> = {}
  for (const [cle, { data }] of [['attente', attente], ['echecs', echecs]] as const) {
    for (const l of (data ?? []) as unknown as Array<{ id: string; concours_alertes: Array<{ count: number }> }>) {
      r[l.id] = { ...(r[l.id] ?? { attente: 0, echecs: 0 }), [cle]: l.concours_alertes[0]?.count ?? 0 }
    }
  }
  return r
}

// ─── Vérifications de Cléo ───────────────────────────────────────────

export interface ResultatVerifications {
  verifiees: string[]
  refusees: Array<{ index: number; erreur: string }>
}

/** Enregistre les fiches relues aujourd'hui sur leur page officielle. La date du jour est posée ici, pas par l'agent. */
export async function enregistrerVerifications(db: SupabaseClient, lot: unknown[], maintenant = new Date()): Promise<ResultatVerifications> {
  const res: ResultatVerifications = { verifiees: [], refusees: [] }
  for (const [index, brute] of lot.entries()) {
    const p = VerificationSchema.safeParse(brute)
    if (!p.success) {
      const issue = p.error.issues[0]
      res.refusees.push({ index, erreur: issue ? `${issue.path.join('.') || 'vérification'} : ${issue.message}` : 'Vérification invalide' })
      continue
    }
    const { id, ref_agent, ...champs } = p.data
    const { data, error } = await db
      .from('concours')
      .update({ ...champs, date_verif: aujourdhuiLibreville(maintenant), updated_at: maintenant.toISOString() })
      .eq(id ? 'id' : 'ref_agent', (id ?? ref_agent)!)
      .select('id')
    if (error || data?.length !== 1) res.refusees.push({ index, erreur: error ? 'Enregistrement impossible' : 'Fiche introuvable' })
    else res.verifiees.push(data[0]!.id as string)
  }
  return res
}

// ─── Passage horaire ─────────────────────────────────────────────────

const ENVOIS_MAX_PAR_PASSAGE = 25
const PAUSE_MS = 3_000
const HEURE_MS = 3_600_000

export interface BilanAlertes {
  envoyees: number
  echecs: number
}

type FicheAlerte = Pick<Concours, 'id' | 'slug' | 'intitule' | 'statut' | 'fiabilite' | 'date_ouverture' | 'date_limite' | 'date_epreuve'>

/**
 * Prévient les personnes inscrites dont le concours vient de recevoir sa date, entre 8 h et 19 h.
 * Les premières inscrites d'abord ; le reste part aux passages suivants.
 * Renvoie null si la lecture échoue (migration pas encore appliquée).
 */
export async function passerAlertesConcours(db: SupabaseClient, maintenant = new Date(), pause = PAUSE_MS): Promise<BilanAlertes | null> {
  const bilan: BilanAlertes = { envoyees: 0, echecs: 0 }
  if (!heureEnvoi(maintenant)) return bilan
  const aujourdHui = aujourdhuiLibreville(maintenant)

  // Un passage interrompu laisse « envoi » : on ne sait pas si le message est parti, l'équipe tranche.
  const { error: absente } = await db
    .from('concours_alertes')
    .update({ statut: 'echec' })
    .eq('statut', 'envoi')
    .lt('updated_at', new Date(maintenant.getTime() - HEURE_MS).toISOString())
  if (absente) return null

  const { data: lues, error } = await db
    .from('concours')
    .select('id, slug, intitule, statut, fiabilite, date_ouverture, date_limite, date_epreuve, concours_alertes!inner(id)')
    .eq('publie', true)
    .eq('concours_alertes.statut', 'en_attente')
    .limit(1, { referencedTable: 'concours_alertes' })
  if (error) return null
  const fiches = new Map(((lues ?? []) as unknown as FicheAlerte[]).filter((c) => dateAnnoncable(c, aujourdHui)).map((c) => [c.id, c]))
  if (!fiches.size) return bilan

  const { data } = await db
    .from('concours_alertes')
    .select('id, concours_id, user_id, telephone')
    .eq('statut', 'en_attente')
    .in('concours_id', [...fiches.keys()])
    .order('created_at')
    .limit(ENVOIS_MAX_PAR_PASSAGE)
  const alertes = (data ?? []) as Array<{ id: string; concours_id: string; user_id: string; telephone: string }>
  const { data: profils } = await db.from('profiles').select('id, full_name').in('id', alertes.map((a) => a.user_id))
  const noms = new Map(((profils ?? []) as Array<{ id: string; full_name: string | null }>).map((p) => [p.id, p.full_name]))

  for (const a of alertes) {
    const c = fiches.get(a.concours_id)!
    // WHY: écriture conditionnelle, pour qu'un second passage ou un désabonnement au même moment ne double pas l'envoi.
    const { data: pris } = await db
      .from('concours_alertes')
      .update({ statut: 'envoi', updated_at: new Date().toISOString() })
      .eq('id', a.id)
      .eq('statut', 'en_attente')
      .select('id')
    if (pris?.length !== 1) continue
    const nom = noms.get(a.user_id) ?? null
    const r = await sendSiteFollowUp(
      a.telephone,
      { kind: 'concours', name: nom, title: c.intitule, page: `/concours/${c.slug}` },
      messageDatePubliee(c, nom, aujourdHui, getAppConfig().brand.siteUrl),
      { id: 'alerte-concours', name: 'Alerte concours' },
    )
    const statut = r.sent ? 'envoyee' : r.reason === 'quota atteint' ? 'en_attente' : 'echec'
    const instant = new Date().toISOString()
    await db.from('concours_alertes').update({ statut, updated_at: instant, ...(r.sent ? { envoyee_le: instant } : {}) }).eq('id', a.id)
    if (r.sent) bilan.envoyees += 1
    else if (statut === 'echec') bilan.echecs += 1
    if (pause) await new Promise((ok) => setTimeout(ok, pause))
  }
  return bilan
}
