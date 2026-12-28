import { sendEmail } from '@/lib/email/send'
import { controlerCatalogue, lireCatalogue } from '@/lib/diagnostic-ia/catalogue'
import { genererCode } from '@/lib/diagnostic-ia/code'
import { lireFiche, type Fiche } from '@/lib/diagnostic-ia/fiche'
import { lienQuestionnaire } from '@/lib/diagnostic-ia/messages'
import { packGenerique } from '@/lib/diagnostic-ia/pack-generique'
import { REFERENTIELS_VERSION } from '@/lib/diagnostic-ia/referentiels'
import { libelleSecteur, SLUGS_SECTEURS_DIAGNOSTIC } from '@/lib/diagnostic-ia/secteurs'
import { consumeRateLimit } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { composerEmailRh, lireVariablesRh, MODELE_RH, origineContact } from './email-rh'
import { lienEssaiProspect } from './essais'
import {
  attendValidation,
  avecLien,
  cleAgent,
  cleLinkedin,
  CreationSchema,
  DELAI_ENTRE_MESSAGES_H,
  envoiAutomatique,
  heureOuvree,
  lienDesinscription,
  nomComparable,
  PIED_WHATSAPP,
  piedEmail,
  plafonds,
  RAISON_VALIDATION,
  REPERE_ESSAI,
  SuiviSchema,
  type ContactSaisi,
  type Etape,
  type MessageSaisi,
} from './regles'

/**
 * Prospection des entreprises côté serveur : création d'une entreprise prospectée (fiche du
 * diagnostic, brief, contacts, messages), suivi, et envoi des messages par email (Resend) ou
 * WhatsApp (WAHA). Appelé par l'API de l'agent (clé AGENT_PROSPECTION_KEY) et par les actions
 * de l'admin (requireAdmin) : ce module ne vérifie pas l'appelant.
 */

type Admin = ReturnType<typeof createAdminClient>
export type Auteur = { type: 'agent' } | { type: 'equipe'; id: string }
export type Echec = { ok: false; status: number; error: string; id?: string }

const auteurColonnes = (a: Auteur) => (a.type === 'agent' ? { auteur: 'agent', auteur_id: null } : { auteur: 'equipe', auteur_id: a.id })
const maintenant = () => new Date().toISOString()

export interface BilanEnvois {
  envoyes: number
  en_attente: number
  raison?: string
}

// ---------- Création ----------

/**
 * Crée l'entreprise prospectée, sa demande de diagnostic (catalogue de secours, prêt à publier),
 * ses contacts et ses messages, puis envoie ceux-ci si l'envoi automatique est actif.
 * Refuse un doublon (même nom comparable) avec l'identifiant de l'entreprise existante.
 *
 * @example
 * const r = await creerProspect(admin, corps, { type: 'agent' })
 * if (!r.ok && r.status === 409) suivreProspect(admin, r.id!, …)
 */
export async function creerProspect(
  admin: Admin,
  saisie: unknown,
  auteur: Auteur,
): Promise<{ ok: true; id: string; diagnostic_id: string; envois: BilanEnvois } | Echec> {
  const lu = CreationSchema.safeParse(saisie)
  if (!lu.success) return { ok: false, status: 400, error: `Données invalides : ${resumeErreurs(lu.error.issues)}` }
  const c = lu.data
  const ficheLue = lireFiche(c.fiche, SLUGS_SECTEURS_DIAGNOSTIC)
  if (!ficheLue.ok) return { ok: false, status: 400, error: `Fiche invalide : ${ficheLue.error}` }
  const fiche = ficheLue.fiche
  const destinataires = c.messages.map((m) => indiceContact(m, c.contacts))
  if (destinataires.some((i) => i === null)) return { ok: false, status: 400, error: 'Un message vise un contact inexistant.' }

  const doublon = await trouverDoublon(admin, fiche.nom)
  if (doublon === undefined) return { ok: false, status: 500, error: 'Lecture des entreprises impossible.' }
  if (doublon) return { ok: false, status: 409, error: 'Cette entreprise existe déjà.', id: doublon }

  const secteur = fiche.secteur === 'autre' ? fiche.activite.slice(0, 80) : libelleSecteur(fiche.secteur)
  const { data: entreprise, error: e1 } = await admin
    .from('company_profiles')
    .insert({
      nom_entreprise: fiche.nom,
      secteur,
      ville: fiche.ville || null,
      contact_nom: fiche.contact.nom,
      contact_email: fiche.contact.email,
      contact_phone: fiche.contact.telephone,
      direction_nom: fiche.contact.nom,
      direction_email: fiche.contact.email,
      notes: auteur.type === 'agent' ? 'Créée par Jade, l’agent de prospection.' : 'Créée depuis la prospection.',
      cree_par_admin: auteur.type === 'equipe' ? auteur.id : null,
      origine: 'prospection',
      prospection_canal: 'jade',
      prospection_etape: 'identifie',
      prospection_score: c.score,
      prospection_brief: c.brief,
      site_web: c.site_web ?? null,
      linkedin_url: c.linkedin_url ?? null,
      prospection_maj_le: maintenant(),
    })
    .select('id')
    .single()
  if (e1 || !entreprise) {
    console.error(`[prospection] création de l'entreprise impossible (${e1?.code})`)
    return { ok: false, status: 500, error: 'Création de l’entreprise impossible.' }
  }
  const companyId = (entreprise as { id: string }).id

  const diagnosticId = await creerDiagnostic(admin, companyId, fiche)
  if (!diagnosticId) return { ok: false, status: 500, error: 'Création du diagnostic impossible.', id: companyId }

  const contactIds = await insererContacts(admin, companyId, c.contacts)
  if (!contactIds) return { ok: false, status: 500, error: 'Enregistrement des contacts impossible.', id: companyId }

  const actions = [
    {
      company_id: companyId,
      canal: 'note',
      statut: 'fait',
      contenu: `Entreprise identifiée (score ${c.score}/100). ${c.brief.potentiel}`,
      ...auteurColonnes(auteur),
    },
    ...c.messages.map((m, i) => ligneMessage(companyId, contactIds[destinataires[i]!], m, auteur)),
  ]
  const { error: e2 } = await admin.from('prospection_actions').insert(actions)
  if (e2) {
    console.error(`[prospection] enregistrement du suivi impossible (${e2.code})`)
    return { ok: false, status: 500, error: 'Enregistrement du suivi impossible.', id: companyId }
  }

  const envois = envoiAutomatique() ? await envoyerEnAttente(admin, { companyId }) : { envoyes: 0, en_attente: c.messages.length, raison: 'envoi automatique coupé' }
  return { ok: true, id: companyId, diagnostic_id: diagnosticId, envois }
}

/**
 * Suivi d'une entreprise déjà prospectée : étape, score, note, nouveaux contacts, nouveaux messages.
 *
 * @example
 * await suivreProspect(admin, id, { etape: 'repondu', note: 'Rappeler jeudi' }, { type: 'agent' })
 */
export async function suivreProspect(
  admin: Admin,
  companyId: string,
  saisie: unknown,
  auteur: Auteur,
): Promise<{ ok: true; envois: BilanEnvois } | Echec> {
  const lu = SuiviSchema.safeParse(saisie)
  if (!lu.success) return { ok: false, status: 400, error: `Données invalides : ${resumeErreurs(lu.error.issues)}` }
  const s = lu.data
  const { data: entreprise } = await admin
    .from('company_profiles')
    .select('id, prospection_etape, prospection_canal')
    .eq('id', companyId)
    .eq('origine', 'prospection')
    .maybeSingle()
  if (!entreprise) return { ok: false, status: 404, error: 'Entreprise prospectée introuvable.' }

  const { prospection_etape: precedente, prospection_canal: canal } = entreprise as { prospection_etape: string | null; prospection_canal: string | null }

  // Destinataires déjà connus, contrôlés avant toute écriture.
  const { data: connus, error: eConnus } = s.messages.length
    ? await admin.from('prospect_contacts').select(COLONNES_VERROU).eq('company_id', companyId).order('created_at')
    : { data: [], error: null }
  if (eConnus) return { ok: false, status: 500, error: 'Lecture des contacts impossible.' }
  const anciens = (connus ?? []) as ContactVerrou[]
  for (const m of s.messages) {
    const vise = m.contact_id ? anciens.find((c) => c.id === m.contact_id) : m.contact === undefined ? (anciens.find((c) => c.principal) ?? anciens[0]) : undefined
    if (vise?.desinscrit) return { ok: false, status: 409, error: 'Contact désinscrit : aucun message ne peut lui être préparé.' }
    if (m.contenu.includes(REPERE_ESSAI) && !(canal === 'rh_linkedin' || (vise && estContactRh(vise)))) {
      return { ok: false, status: 400, error: 'Le lien d’essai est réservé aux contacts RH.' }
    }
  }

  const maj: Record<string, unknown> = { prospection_maj_le: maintenant() }
  if (s.etape) maj.prospection_etape = s.etape
  if (s.score !== undefined) maj.prospection_score = s.score
  const { error: e0 } = await admin.from('company_profiles').update(maj).eq('id', companyId)
  if (e0) return { ok: false, status: 500, error: 'Mise à jour impossible.' }

  const nouveaux = s.contacts.length ? await insererContacts(admin, companyId, s.contacts) : []
  if (!nouveaux) return { ok: false, status: 500, error: 'Enregistrement des contacts impossible.' }
  const { data: existants } = await admin.from('prospect_contacts').select('id, principal').eq('company_id', companyId).order('created_at')
  const tous = (existants ?? []) as { id: string; principal: boolean }[]

  // WHY: le lot est inséré d'un bloc ; `validation_requise` (NOT NULL) doit figurer sur chaque ligne, sinon elle vaut NULL et tout est refusé.
  const lignes: Record<string, unknown>[] = []
  if (s.etape && s.etape !== precedente) {
    lignes.push({ company_id: companyId, canal: 'etape', statut: 'fait', contenu: `Étape : ${s.etape}`, validation_requise: false, ...auteurColonnes(auteur) })
  }
  if (s.note) lignes.push({ company_id: companyId, canal: 'note', statut: 'fait', contenu: s.note, validation_requise: false, ...auteurColonnes(auteur) })
  for (const m of s.messages) {
    const contactId = m.contact_id
      ? tous.find((t) => t.id === m.contact_id)?.id
      : m.contact !== undefined
        ? nouveaux[m.contact]
        : (tous.find((t) => t.principal) ?? tous[0])?.id
    if (!contactId) return { ok: false, status: 400, error: 'Un message vise un contact inexistant.' }
    const vise = anciens.find((c) => c.id === contactId)
    // WHY: tout message à un RH attend Franck, même écrit par ce chemin et même dans une entreprise déjà suivie par Jade.
    const verrou = canal === 'rh_linkedin' || (vise !== undefined && estContactRh(vise))
    lignes.push({ ...ligneMessage(companyId, contactId, m, auteur), validation_requise: verrou })
  }
  if (lignes.length) {
    const { error } = await admin.from('prospection_actions').insert(lignes)
    if (error) return { ok: false, status: 500, error: 'Enregistrement du suivi impossible.' }
  }
  const envois =
    s.messages.length && envoiAutomatique() ? await envoyerEnAttente(admin, { companyId }) : { envoyes: 0, en_attente: s.messages.length }
  return { ok: true, envois }
}

const COLONNES_VERROU = 'id, principal, desinscrit, priorite, email_statut, poste_statut'
interface ContactVerrou {
  id: string
  principal: boolean
  desinscrit: boolean
  priorite: string | null
  email_statut: string | null
  poste_statut: string | null
}
/** Contact venu de la prospection RH : l'une des informations propres à ce parcours est renseignée. */
const estContactRh = (c: Pick<ContactVerrou, 'priorite' | 'email_statut' | 'poste_statut'>) => Boolean(c.priorite || c.email_statut || c.poste_statut)

// ---------- Lecture ----------

export interface ProspectResume {
  id: string
  nom: string
  secteur: string | null
  ville: string | null
  etape: Etape | null
  score: number | null
  canal: string | null
  maj_le: string | null
  diagnostic: { statut: string; code: string | null; lien: string | null; reponses: number } | null
  contacts: { id: string; nom: string; fonction: string | null; email: boolean; whatsapp: boolean; linkedin: boolean; desinscrit: boolean; rh: EtatRh | null }[]
  derniers_messages: { contact_id: string | null; canal: string; statut: string; date: string }[]
}

/** Où en est un contact RH ; null pour un contact de la prospection de Jade. */
export interface EtatRh {
  priorite: string | null
  email_statut: string | null
  poste_statut: string | null
}
const etatRh = (c: EtatRh): EtatRh | null =>
  estContactRh(c) ? { priorite: c.priorite, email_statut: c.email_statut, poste_statut: c.poste_statut } : null

/** Toutes les entreprises prospectées, avec contacts, diagnostic et derniers messages. */
export async function lireProspects(admin: Admin): Promise<ProspectResume[] | null> {
  const { data: entreprises, error } = await admin
    .from('company_profiles')
    .select('id, nom_entreprise, secteur, ville, prospection_etape, prospection_score, prospection_canal, prospection_maj_le')
    .eq('origine', 'prospection')
    .order('prospection_maj_le', { ascending: false })
  if (error) return null
  const liste = (entreprises ?? []) as {
    id: string
    nom_entreprise: string
    secteur: string | null
    ville: string | null
    prospection_etape: Etape | null
    prospection_score: number | null
    prospection_canal: string | null
    prospection_maj_le: string | null
  }[]
  if (!liste.length) return []
  const ids = liste.map((e) => e.id)
  const [{ data: contacts }, { data: actions }, { data: diagnostics }] = await Promise.all([
    admin.from('prospect_contacts').select('id, company_id, nom, fonction, email, whatsapp, linkedin_url, desinscrit, priorite, email_statut, poste_statut').in('company_id', ids),
    admin
      .from('prospection_actions')
      .select('company_id, contact_id, canal, statut, created_at, envoye_le')
      .in('company_id', ids)
      .in('canal', ['email', 'whatsapp', 'linkedin'])
      .order('created_at', { ascending: false }),
    admin.from('company_diagnostics').select('id, company_id, statut, code, created_at').in('company_id', ids).order('created_at', { ascending: false }),
  ])
  const diags = (diagnostics ?? []) as { id: string; company_id: string; statut: string; code: string | null }[]
  const reponses = await compterReponses(admin, diags.map((d) => d.id))
  return liste.map((e) => {
    const d = diags.find((x) => x.company_id === e.id)
    return {
      id: e.id,
      nom: e.nom_entreprise,
      secteur: e.secteur,
      ville: e.ville,
      etape: e.prospection_etape,
      score: e.prospection_score,
      canal: e.prospection_canal,
      maj_le: e.prospection_maj_le,
      diagnostic: d ? { statut: d.statut, code: d.code, lien: d.code ? lienQuestionnaire(d.code) : null, reponses: reponses.get(d.id) ?? 0 } : null,
      contacts: ((contacts ?? []) as ContactLigne[])
        .filter((x) => x.company_id === e.id)
        .map((x) => ({
          id: x.id,
          nom: x.nom,
          fonction: x.fonction,
          email: Boolean(x.email),
          whatsapp: Boolean(x.whatsapp),
          linkedin: Boolean(x.linkedin_url),
          desinscrit: x.desinscrit,
          rh: etatRh(x),
        })),
      derniers_messages: ((actions ?? []) as { company_id: string; contact_id: string | null; canal: string; statut: string; created_at: string; envoye_le: string | null }[])
        .filter((a) => a.company_id === e.id)
        .slice(0, 6)
        .map((a) => ({ contact_id: a.contact_id, canal: a.canal, statut: a.statut, date: a.envoye_le ?? a.created_at })),
    }
  })
}

interface ContactLigne {
  id: string
  company_id: string
  nom: string
  fonction: string | null
  email: string | null
  whatsapp: string | null
  linkedin_url: string | null
  source_url: string
  source_date: string | null
  principal: boolean
  desinscrit: boolean
  priorite: string | null
  email_statut: string | null
  poste_statut: string | null
  en_poste_depuis: string | null
}

export interface ActionLigne {
  id: string
  company_id: string
  contact_id: string | null
  canal: 'email' | 'whatsapp' | 'linkedin' | 'note' | 'etape'
  statut: 'a_valider' | 'en_cours' | 'envoye' | 'echec' | 'annule' | 'fait'
  objet: string | null
  contenu: string
  auteur: 'agent' | 'equipe'
  envoye_le: string | null
  erreur: string | null
  created_at: string
  validation_requise: boolean
  valide_le: string | null
  modele: string | null
  variables: unknown
}

export interface DossierProspection {
  etape: Etape | null
  score: number | null
  brief: { resume?: string; potentiel?: string; besoins?: string[]; declencheurs?: string[]; sources?: { url: string; date?: string }[] } | null
  site_web: string | null
  linkedin_url: string | null
  contacts: Omit<ContactLigne, 'company_id'>[]
  actions: ActionLigne[]
  diagnostic: { id: string; statut: string; code: string | null; lien: string | null; reponses: number } | null
}

/** Le volet prospection d'une entreprise ; null si elle ne vient pas de la prospection. */
export async function lireDossierProspection(admin: Admin, companyId: string): Promise<DossierProspection | null> {
  const { data: e } = await admin
    .from('company_profiles')
    .select('prospection_etape, prospection_score, prospection_brief, site_web, linkedin_url, origine')
    .eq('id', companyId)
    .maybeSingle()
  const ligne = e as { prospection_etape: Etape | null; prospection_score: number | null; prospection_brief: DossierProspection['brief']; site_web: string | null; linkedin_url: string | null; origine: string | null } | null
  if (!ligne || ligne.origine !== 'prospection') return null
  const [{ data: contacts }, { data: actions }, { data: diag }] = await Promise.all([
    admin
      .from('prospect_contacts')
      .select('id, nom, fonction, email, whatsapp, linkedin_url, source_url, source_date, principal, desinscrit, priorite, email_statut, poste_statut, en_poste_depuis')
      .eq('company_id', companyId)
      .order('created_at'),
    admin
      .from('prospection_actions')
      .select('id, company_id, contact_id, canal, statut, objet, contenu, auteur, envoye_le, erreur, created_at, validation_requise, valide_le, modele, variables')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false }),
    admin.from('company_diagnostics').select('id, statut, code').eq('company_id', companyId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  const d = diag as { id: string; statut: string; code: string | null } | null
  const reponses = d ? await compterReponses(admin, [d.id]) : new Map<string, number>()
  return {
    etape: ligne.prospection_etape,
    score: ligne.prospection_score,
    brief: ligne.prospection_brief,
    site_web: ligne.site_web,
    linkedin_url: ligne.linkedin_url,
    contacts: (contacts ?? []) as Omit<ContactLigne, 'company_id'>[],
    actions: (actions ?? []) as ActionLigne[],
    diagnostic: d ? { ...d, lien: d.code ? lienQuestionnaire(d.code) : null, reponses: reponses.get(d.id) ?? 0 } : null,
  }
}

export interface MessageEnAttente extends ActionLigne {
  entreprise: string
  contact: { nom: string; fonction: string | null; email: string | null; whatsapp: string | null; linkedin_url: string | null } | null
}

/** Messages qui attendent un envoi ou un geste de l'équipe (LinkedIn, plafond, échec). */
export async function lireMessagesEnAttente(admin: Admin): Promise<MessageEnAttente[] | null> {
  const { data, error } = await admin
    .from('prospection_actions')
    .select('id, company_id, contact_id, canal, statut, objet, contenu, auteur, envoye_le, erreur, created_at, validation_requise, valide_le, modele, variables')
    .in('statut', ['a_valider', 'echec'])
    .in('canal', ['email', 'whatsapp', 'linkedin'])
    .order('created_at')
    .limit(200)
  if (error) return null
  const actions = (data ?? []) as ActionLigne[]
  if (!actions.length) return []
  const [{ data: entreprises }, { data: contacts }] = await Promise.all([
    admin.from('company_profiles').select('id, nom_entreprise').in('id', [...new Set(actions.map((a) => a.company_id))]),
    admin
      .from('prospect_contacts')
      .select('id, nom, fonction, email, whatsapp, linkedin_url')
      .in('id', actions.map((a) => a.contact_id).filter((x): x is string => Boolean(x))),
  ])
  const noms = new Map(((entreprises ?? []) as { id: string; nom_entreprise: string }[]).map((e) => [e.id, e.nom_entreprise]))
  const parId = new Map(((contacts ?? []) as (MessageEnAttente['contact'] & { id: string })[]).map((c) => [c.id, c]))
  return actions.map((a) => ({ ...a, entreprise: noms.get(a.company_id) ?? '—', contact: (a.contact_id && parId.get(a.contact_id)) || null }))
}

// ---------- Envoi ----------

/**
 * Envoie les messages email et WhatsApp en attente, du plus ancien au plus récent, dans la limite des
 * plafonds du jour. Hors heures ouvrées de Libreville, rien ne part (sauf `force`, geste de l'équipe).
 */
export async function envoyerEnAttente(admin: Admin, opts: { companyId?: string; force?: boolean } = {}): Promise<BilanEnvois> {
  let requete = admin
    .from('prospection_actions')
    .select('id')
    .eq('statut', 'a_valider')
    .in('canal', ['email', 'whatsapp'])
    // Filtré en base : les messages à valider ne prennent pas la place des autres dans la limite.
    .or(DEVERROUILLE)
    .order('created_at')
    .limit(60)
  if (opts.companyId) requete = requete.eq('company_id', opts.companyId)
  const { data } = await requete
  const ids = ((data ?? []) as { id: string }[]).map((a) => a.id)
  if (!opts.force && !heureOuvree()) return { envoyes: 0, en_attente: ids.length, raison: 'hors heures ouvrées (lun-ven, 8 h-18 h)' }
  let envoyes = 0
  const satures = new Set<string>()
  for (const id of ids) {
    const r = await envoyerAction(admin, id, { force: opts.force, canauxSatures: satures })
    if (r.ok) envoyes++
  }
  return { envoyes, en_attente: ids.length - envoyes, ...(satures.size ? { raison: `plafond du jour atteint : ${[...satures].join(', ')}` } : {}) }
}

/** Filtre PostgREST des messages qui ont le droit de partir : sans validation requise, ou validés. */
const DEVERROUILLE = 'validation_requise.eq.false,valide_le.not.is.null'

type ResultatEnvoi = { ok: true } | { ok: false; error: string }

/**
 * Envoie un message préparé. Ordre des contrôles : canal envoyable, validation donnée (`force` ne
 * la remplace pas), contact joignable et non désinscrit,
 * délai depuis le dernier message, lien du diagnostic, plafond du jour. Un contrôle qui bloque laisse
 * le message « à valider » avec la raison ; un envoi refusé par le fournisseur le passe « en échec ».
 */
export async function envoyerAction(
  admin: Admin,
  actionId: string,
  opts: { force?: boolean; canauxSatures?: Set<string> } = {},
): Promise<ResultatEnvoi> {
  const { data } = await admin
    .from('prospection_actions')
    .select('id, company_id, contact_id, canal, statut, objet, contenu, validation_requise, valide_le, modele, variables')
    .eq('id', actionId)
    .maybeSingle()
  const action = data as Pick<
    ActionLigne,
    'id' | 'company_id' | 'contact_id' | 'canal' | 'statut' | 'objet' | 'contenu' | 'validation_requise' | 'valide_le' | 'modele' | 'variables'
  > | null
  if (!action) return { ok: false, error: 'Message introuvable.' }
  if (action.canal !== 'email' && action.canal !== 'whatsapp') return { ok: false, error: 'Ce canal s’envoie à la main.' }
  if (!['a_valider', 'echec'].includes(action.statut)) return { ok: false, error: 'Ce message n’est plus en attente.' }
  if (attendValidation(action)) return { ok: false, error: RAISON_VALIDATION }
  if (opts.canauxSatures?.has(action.canal)) return { ok: false, error: 'Plafond du jour atteint.' }

  // Verrou : un seul envoi, même si l'agent et l'équipe cliquent en même temps.
  const { data: pris } = await admin
    .from('prospection_actions')
    .update({ statut: 'en_cours', erreur: null })
    .eq('id', actionId)
    .in('statut', ['a_valider', 'echec'])
    // Revérifié à la prise : une correction faite entre-temps a pu effacer la validation.
    .or(DEVERROUILLE)
    .select('id')
  if (!pris || !(pris as unknown[]).length) return { ok: false, error: 'Ce message est déjà en cours d’envoi.' }
  const enAttente = async (raison: string): Promise<ResultatEnvoi> => {
    await admin.from('prospection_actions').update({ statut: 'a_valider', erreur: raison }).eq('id', actionId)
    return { ok: false, error: raison }
  }

  const { data: c } = action.contact_id
    ? await admin.from('prospect_contacts').select('id, email, whatsapp, linkedin_url, source_url, desinscrit, poste_statut, email_origine, email_source_url').eq('id', action.contact_id).maybeSingle()
    : { data: null }
  const contact = c as {
    id: string
    email: string | null
    whatsapp: string | null
    linkedin_url: string | null
    source_url: string
    desinscrit: boolean
    poste_statut: string | null
    email_origine: string | null
    email_source_url: string | null
  } | null
  if (!contact) return enAttente('Contact introuvable.')
  const desinscrit = contact.desinscrit || (await desinscritAilleurs(admin, contact))
  if (desinscrit === null) return enAttente('Vérification des désinscriptions impossible.')
  if (desinscrit) {
    await admin.from('prospection_actions').update({ statut: 'annule', erreur: 'Contact désinscrit.' }).eq('id', actionId)
    return { ok: false, error: 'Contact désinscrit.' }
  }
  if (contact.poste_statut === 'parti') {
    await admin.from('prospection_actions').update({ statut: 'annule', erreur: 'A changé de poste.' }).eq('id', actionId)
    return { ok: false, error: 'Ce contact a changé de poste.' }
  }
  const adresse = action.canal === 'email' ? contact.email : contact.whatsapp
  if (!adresse) return enAttente(action.canal === 'email' ? 'Pas d’email pour ce contact.' : 'Pas de WhatsApp pour ce contact.')

  if (!opts.force && (await messageRecent(admin, contact.id, actionId))) {
    return enAttente(`Un message a déjà été envoyé à ce contact il y a moins de ${DELAI_ENTRE_MESSAGES_H} h.`)
  }

  const variables = action.modele === MODELE_RH ? lireVariablesRh(action.variables) : null
  if (action.modele && !variables) return enAttente('Les variables de l’e-mail sont incomplètes : préparez-le à nouveau.')

  const secret = cleAgent()
  const expediteur = process.env.PROSPECTION_EMAIL_FROM
  if (action.canal === 'email' && (!secret || !expediteur)) {
    return enAttente('Envoi email non configuré (PROSPECTION_EMAIL_FROM, AGENT_PROSPECTION_KEY).')
  }

  // Les liens se créent ici, au moment de l'envoi, jamais à la préparation.
  const lien = await lienDiagnostic(admin, action.company_id)
  let contenu = avecLien(action.contenu, lien)
  if (contenu === null || (variables && !lien)) return enAttente('Le diagnostic n’a pas pu être publié : ouvrez-le dans l’admin.')
  let lienEssai: string | null = null
  if (variables || contenu.includes(REPERE_ESSAI)) {
    lienEssai = await lienEssaiProspect(admin, contact.id)
    if (!lienEssai) return enAttente('Le lien de l’essai de 48 h n’a pas pu être créé (liaison Studia Live).')
    contenu = contenu.split(REPERE_ESSAI).join(lienEssai)
  }

  const plafond = plafonds()[action.canal]
  if (!(await consumeRateLimit(`prospection:${action.canal}:jour`, { limit: plafond, windowSeconds: 86_400 }))) {
    opts.canauxSatures?.add(action.canal)
    return enAttente('Plafond du jour atteint : le message partira au prochain passage.')
  }

  let envoye: boolean
  let texteFinal = contenu
  if (action.canal === 'email') {
    const stop = lienDesinscription(secret!, contact.id)
    const unClic = stop.replace('/desinscription?', '/api/prospection/desinscription?')
    let html: string | undefined
    let sujet = action.objet || 'Diagnostic IA gratuit pour vos équipes'
    if (variables) {
      const e = composerRh({ ...variables, sujet: action.objet ?? undefined, lien_diagnostic: lien!, lien_essai: lienEssai!, lien_desinscription: stop })
      if (!e) return enAttente('L’e-mail n’a pas pu être composé : vérifiez ses textes.')
      sujet = e.sujet
      texteFinal = e.texte
      html = e.html
    } else {
      texteFinal = contenu + piedEmail(stop, contact.source_url, contact.email_origine === 'service' ? origineContact(contact) : null)
    }
    envoye = await sendEmail({
      to: adresse,
      subject: sujet,
      text: texteFinal,
      ...(html ? { html } : {}),
      from: expediteur,
      replyTo: process.env.PROSPECTION_REPLY_TO || undefined,
      headers: { 'List-Unsubscribe': `<${unClic}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }).catch(() => false)
  } else {
    texteFinal = contenu + PIED_WHATSAPP
    envoye = await sendWhatsApp(adresse, texteFinal).catch(() => false)
  }

  if (!envoye) {
    await admin.from('prospection_actions').update({ statut: 'echec', erreur: 'Envoi refusé par le fournisseur.' }).eq('id', actionId)
    return { ok: false, error: 'Envoi refusé par le fournisseur.' }
  }
  await admin.from('prospection_actions').update({ statut: 'envoye', envoye_le: maintenant(), contenu: texteFinal, erreur: null }).eq('id', actionId)
  await admin
    .from('company_profiles')
    .update({ prospection_etape: 'contacte', prospection_maj_le: maintenant() })
    .eq('id', action.company_id)
    .eq('prospection_etape', 'identifie')
  return { ok: true }
}

/**
 * Enregistre la validation d'un message verrouillé par un membre de l'équipe. Refuse un message
 * destiné à un contact désinscrit. N'envoie rien : l'appelant enchaîne avec envoyerAction.
 */
export async function validerAction(admin: Admin, actionId: string, userId: string): Promise<ResultatEnvoi> {
  const { data } = await admin.from('prospection_actions').select('id, contact_id').eq('id', actionId).maybeSingle()
  const action = data as { id: string; contact_id: string | null } | null
  if (!action?.contact_id) return { ok: false, error: 'Message introuvable.' }
  const { data: c } = await admin
    .from('prospect_contacts')
    .select('id, email, whatsapp, linkedin_url, desinscrit, poste_statut')
    .eq('id', action.contact_id)
    .maybeSingle()
  const contact = c as (Coordonnees & { desinscrit: boolean; poste_statut: string | null }) | null
  if (!contact || contact.desinscrit || (await desinscritAilleurs(admin, contact)) !== false) return { ok: false, error: 'Contact désinscrit.' }
  if (contact.poste_statut === 'parti') return { ok: false, error: 'Ce contact a changé de poste.' }
  const { data: valide, error } = await admin
    .from('prospection_actions')
    .update({ valide_le: maintenant(), valide_par: userId })
    .eq('id', actionId)
    .eq('validation_requise', true)
    .in('statut', ['a_valider', 'echec'])
    .select('id')
  if (error || !valide || !(valide as unknown[]).length) return { ok: false, error: 'Validation impossible. Rechargez la page.' }
  return { ok: true }
}

/** Désinscrit un contact (lien du pied d'email, réponse STOP, geste de l'équipe) et annule ses messages en attente. */
export async function desinscrire(admin: Admin, contactId: string): Promise<boolean> {
  const { error } = await admin.from('prospect_contacts').update({ desinscrit: true, desinscrit_le: maintenant() }).eq('id', contactId)
  if (error) return false
  await admin
    .from('prospection_actions')
    .update({ statut: 'annule', erreur: 'Contact désinscrit.' })
    .eq('contact_id', contactId)
    .in('statut', ['a_valider', 'echec'])
  return true
}

interface Coordonnees {
  id: string
  email: string | null
  whatsapp: string | null
  linkedin_url: string | null
}

/**
 * La même personne s'est-elle désinscrite sous une autre fiche (même e-mail, WhatsApp ou LinkedIn) ?
 * Null si la lecture échoue. WHY: une désinscription est définitive ; recréer le contact ne la contourne pas.
 */
export async function desinscritAilleurs(admin: Admin, c: Coordonnees): Promise<boolean | null> {
  const { data, error } = await admin.from('prospect_contacts').select('id, email, whatsapp, linkedin_url').eq('desinscrit', true)
  if (error) return null
  return ((data ?? []) as Coordonnees[]).some((x) => x.id !== c.id && memePersonne(x, c))
}

const chiffres = (v: string | null) => (v ?? '').replace(/\D/g, '').slice(-8)

/** Même e-mail, même WhatsApp ou même profil LinkedIn. */
export function memePersonne(a: Omit<Coordonnees, 'id'>, b: Omit<Coordonnees, 'id'>): boolean {
  const memeEmail = Boolean(a.email && b.email) && a.email!.trim().toLowerCase() === b.email!.trim().toLowerCase()
  const memeWhatsapp = chiffres(a.whatsapp).length === 8 && chiffres(a.whatsapp) === chiffres(b.whatsapp)
  const profil = cleLinkedin(a.linkedin_url)
  return memeEmail || memeWhatsapp || (profil !== null && profil === cleLinkedin(b.linkedin_url))
}

function composerRh(v: Parameters<typeof composerEmailRh>[0]): ReturnType<typeof composerEmailRh> | null {
  try {
    return composerEmailRh(v)
  } catch {
    return null
  }
}

// ---------- Aides ----------

function resumeErreurs(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues
    .slice(0, 5)
    .map((i) => `${i.path.map(String).join('.') || 'corps'} (${i.message})`)
    .join(' ; ')
}

function indiceContact(m: MessageSaisi, contacts: ContactSaisi[]): number | null {
  if (m.contact !== undefined) return m.contact < contacts.length ? m.contact : null
  const principal = contacts.findIndex((c) => c.principal)
  return principal >= 0 ? principal : 0
}

function ligneMessage(companyId: string, contactId: string | undefined, m: MessageSaisi, auteur: Auteur) {
  return {
    company_id: companyId,
    contact_id: contactId ?? null,
    canal: m.canal,
    statut: 'a_valider',
    objet: m.objet ?? null,
    contenu: m.contenu,
    ...auteurColonnes(auteur),
  }
}

/** Identifiant de l'entreprise de même nom ; null s'il n'y en a pas ; undefined si la lecture échoue. */
async function trouverDoublon(admin: Admin, nom: string): Promise<string | null | undefined> {
  const { data, error } = await admin.from('company_profiles').select('id, nom_entreprise')
  if (error) return undefined
  const cible = nomComparable(nom)
  return ((data ?? []) as { id: string; nom_entreprise: string }[]).find((e) => nomComparable(e.nom_entreprise) === cible)?.id ?? null
}

export async function creerDiagnostic(admin: Admin, companyId: string, fiche: Fiche): Promise<string | null> {
  // WHY: le catalogue de secours rend le questionnaire publiable tout de suite ; l'équipe peut
  // le régénérer avec le modèle depuis l'admin tant qu'il n'est pas publié.
  const catalogue = packGenerique(fiche.departements)
  const defauts = controlerCatalogue(catalogue, fiche.departements)
  const { data, error } = await admin
    .from('company_diagnostics')
    .insert({
      company_id: companyId,
      demandeur_id: null,
      statut: defauts.length ? 'demande' : 'a_valider',
      fiche,
      config: defauts.length ? null : catalogue,
      defauts,
      origine_config: defauts.length ? null : 'pack',
      referentiels_version: REFERENTIELS_VERSION,
    })
    .select('id')
    .single()
  if (error || !data) {
    console.error(`[prospection] création du diagnostic impossible (${error?.code})`)
    return null
  }
  return (data as { id: string }).id
}

async function insererContacts(admin: Admin, companyId: string, contacts: ContactSaisi[]): Promise<string[] | null> {
  const { data, error } = await admin
    .from('prospect_contacts')
    .insert(
      contacts.map((c) => ({
        company_id: companyId,
        nom: c.nom,
        fonction: c.fonction ?? null,
        email: c.email ?? null,
        whatsapp: c.whatsapp ?? null,
        linkedin_url: c.linkedin_url ?? null,
        source_url: c.source_url,
        source_date: c.source_date ?? null,
        principal: c.principal,
      })),
    )
    .select('id')
  if (error || !data) {
    console.error(`[prospection] contacts impossibles (${error?.code})`)
    return null
  }
  return (data as { id: string }[]).map((d) => d.id)
}

async function messageRecent(admin: Admin, contactId: string, sauf: string): Promise<boolean> {
  const depuis = new Date(Date.now() - DELAI_ENTRE_MESSAGES_H * 3_600_000).toISOString()
  const { data } = await admin
    .from('prospection_actions')
    .select('id')
    .eq('contact_id', contactId)
    .eq('statut', 'envoye')
    .gte('envoye_le', depuis)
    .neq('id', sauf)
    .limit(1)
  return Boolean(data && (data as unknown[]).length)
}

async function compterReponses(admin: Admin, diagnosticIds: string[]): Promise<Map<string, number>> {
  const compte = new Map<string, number>()
  if (!diagnosticIds.length) return compte
  const { data } = await admin.from('company_diagnostic_responses').select('diagnostic_id').in('diagnostic_id', diagnosticIds)
  for (const r of (data ?? []) as { diagnostic_id: string }[]) compte.set(r.diagnostic_id, (compte.get(r.diagnostic_id) ?? 0) + 1)
  return compte
}

const UNICITE_VIOLEE = '23505'

/**
 * Lien public du questionnaire de l'entreprise. Publie le diagnostic s'il est prêt (« a_valider »
 * avec un catalogue sans défaut) ; null s'il ne peut pas l'être.
 * WHY: publier un diagnostic de prospection n'écrit à personne (pas de demandeur), seul ce message part.
 */
export async function lienDiagnostic(admin: Admin, companyId: string): Promise<string | null> {
  const { data } = await admin
    .from('company_diagnostics')
    .select('id, statut, code, config, fiche, updated_at')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  const d = data as { id: string; statut: string; code: string | null; config: unknown; fiche: Fiche; updated_at: string } | null
  if (!d) return null
  if ((d.statut === 'publie' || d.statut === 'clos') && d.code) return lienQuestionnaire(d.code)
  if (d.statut !== 'a_valider') return null
  const catalogue = lireCatalogue(d.config)
  if (!catalogue || controlerCatalogue(catalogue, d.fiche.departements).length) return null
  for (let essai = 0; essai < 5; essai++) {
    const code = genererCode()
    const { data: maj, error } = await admin
      .from('company_diagnostics')
      .update({ statut: 'publie', code, defauts: [], publie_le: maintenant() })
      .eq('id', d.id)
      .eq('statut', 'a_valider')
      .eq('updated_at', d.updated_at)
      .select('code')
    if (error?.code === UNICITE_VIOLEE) continue
    if (error || !maj || !(maj as unknown[]).length) {
      // Publié entre-temps par l'équipe : relire.
      const { data: relu } = await admin.from('company_diagnostics').select('statut, code').eq('id', d.id).maybeSingle()
      const r = relu as { statut: string; code: string | null } | null
      return r?.code && (r.statut === 'publie' || r.statut === 'clos') ? lienQuestionnaire(r.code) : null
    }
    await admin.from('company_profiles').update({ prospection_maj_le: maintenant() }).eq('id', companyId)
    return lienQuestionnaire(code)
  }
  return null
}
