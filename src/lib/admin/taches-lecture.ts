import { aujourdhuiLibreville } from '@/lib/concours/regles'
import { getAppConfig } from '@/lib/config/app-config'
import { TODAY_WINDOW_MS } from '@/lib/copilot/task-rules'
import { lienValidation } from '@/lib/marketing/agent'
import { cleAgent, envoiAutomatique } from '@/lib/prospection/regles'
import { lireContactsRh } from '@/lib/prospection/rh'
import { lireMessagesEnAttente } from '@/lib/prospection/service'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  fenetre, NOTE_COURRIER, tachesConcours, tachesCourriers, tachesMessages, tachesPublications, tachesRh, tachesSuites, tachesWhatsApp,
  type CompteSuivi, type Fenetre, type LigneConcours, type LigneEntreprise, type LignePublication, type LigneRelance,
} from './taches'

type Admin = ReturnType<typeof createAdminClient>
type Reponse = PromiseLike<{ data: unknown; error: { message: string } | null }>

/** Lignes d'une requête, ou null si la lecture échoue (table absente, base injoignable). */
async function lignes<T>(nom: string, requete: Reponse): Promise<T[] | null> {
  const { data, error } = await requete
  if (error) {
    console.error(`[admin] tâches, lecture ${nom}:`, error.message)
    return null
  }
  return (data ?? []) as T[]
}

/** Gestes attendus sur les dossiers des inscrits, ou null tant que leur migration manque. */
async function compterSuivi(admin: Admin): Promise<CompteSuivi | null> {
  const [messages, pieces, rdv] = await Promise.all([
    admin.from('concours_dossier_messages').select('id', { count: 'exact', head: true }).eq('statut', 'a_valider'),
    admin.from('concours_dossier_pieces').select('id', { count: 'exact', head: true }).eq('statut', 'recue'),
    admin.from('concours_dossiers').select('id', { count: 'exact', head: true }).not('rdv_souhait', 'is', null).is('rdv_le', null).is('clos_le', null),
  ])
  if (messages.error || pieces.error || rdv.error) return null
  return { messages: messages.count ?? 0, pieces: pieces.count ?? 0, rdv: rdv.count ?? 0 }
}

/**
 * Fenêtres « À faire » du tableau de bord. Lecture seule ; une source en panne
 * marque sa fenêtre indisponible sans toucher aux autres. L'appelant a déjà
 * passé requireAdmin().
 */
export async function lireFenetres(admin: Admin, maintenant: Date): Promise<Fenetre[]> {
  const [messages, contactsRh, entreprises, depots, diagnostics, posts, fiches, demandes, relances] = await Promise.all([
    lireMessagesEnAttente(admin),
    lireContactsRh(admin),
    lignes<LigneEntreprise>('prospects', admin
      .from('company_profiles')
      .select('id, nom_entreprise, ville, prospection_etape, prospection_canal, created_at')
      .eq('origine', 'prospection')
      .order('created_at', { ascending: false })
      .limit(1000)),
    lignes<{ company_id: string }>('courriers déposés', admin
      .from('prospection_actions')
      .select('company_id')
      .eq('canal', 'note')
      .eq('contenu', NOTE_COURRIER)
      .order('created_at', { ascending: false })
      .limit(1000)),
    lignes<{
      id: string
      company_id: string
      statut: string
      company_profiles: { nom_entreprise: string; origine: string | null } | null
      company_diagnostic_responses: { count: number }[]
    }>('diagnostics', admin
      .from('company_diagnostics')
      .select('id, company_id, statut, company_profiles(nom_entreprise, origine), company_diagnostic_responses(count)')
      .in('statut', ['demande', 'a_valider', 'publie'])
      .order('created_at', { ascending: false })
      .limit(1000)),
    lignes<LignePublication>('publications', admin
      .from('marketing_posts')
      .select('id, numero, canaux, texte, statut, publier_le')
      .in('statut', ['en_attente', 'echec'])
      .order('publier_le')
      .limit(200)),
    lignes<LigneConcours>('concours', admin
      .from('concours')
      .select('id, intitule, publie, statut, source, date_limite')
      .order('date_limite')
      .limit(1000)),
    lignes<{ id: string; nom: string; concours: { intitule: string } | null }>('demandes de concours', admin
      .from('concours_inscriptions')
      .select('id, nom, concours(intitule)')
      .eq('statut', 'nouvelle')
      .order('created_at')
      .limit(200)),
    lignes<Omit<LigneRelance, 'conversation'> & { wa_conversations: LigneRelance['conversation'] }>('relances WhatsApp', admin
      .from('wa_copilot_tasks')
      .select('id, conversation_id, kind, status, due_at, label, created_at, wa_conversations(name, phone, last_inbound_at)')
      .eq('status', 'open')
      .lte('due_at', new Date(maintenant.getTime() + TODAY_WINDOW_MS).toISOString())
      .order('due_at')
      .limit(500)),
  ])

  const suivi = await compterSuivi(admin)

  const secret = cleAgent()
  // Sans clé, le lien signé n'existe pas : on ouvre la page, qui l'explique.
  const lienPost = (id: string) => (secret ? lienValidation('', secret, id) : '/valider-post')

  return [
    fenetre('messages', messages && tachesMessages(messages, envoiAutomatique())),
    fenetre('rh', contactsRh && tachesRh(contactsRh, maintenant)),
    fenetre('courriers', entreprises && depots && tachesCourriers(entreprises, new Set(depots.map((d) => d.company_id)), maintenant)),
    fenetre('suites', entreprises && diagnostics && tachesSuites(
      entreprises,
      diagnostics.map((d) => ({
        id: d.id,
        company_id: d.company_id,
        statut: d.statut,
        entreprise: d.company_profiles?.nom_entreprise ?? 'Entreprise',
        origine: d.company_profiles?.origine ?? null,
        reponses: d.company_diagnostic_responses?.[0]?.count ?? 0,
      })),
    )),
    fenetre('publications', posts && tachesPublications(posts, lienPost, maintenant)),
    fenetre('concours', fiches && demandes && tachesConcours(
      fiches,
      demandes.map((d) => ({ id: d.id, nom: d.nom, concours: d.concours?.intitule ?? 'concours' })),
      aujourdhuiLibreville(maintenant),
      suivi,
    )),
    fenetre('whatsapp', relances && tachesWhatsApp(
      relances.map(({ wa_conversations, ...r }) => ({ ...r, conversation: wa_conversations })),
      maintenant,
      getAppConfig().country.timezone,
    )),
  ]
}
