import { departementsParSecteur } from '@/lib/diagnostic-ia/departements-secteur'
import { lireFicheProspect } from '@/lib/diagnostic-ia/fiche'
import { libelleSecteur, SECTEURS_DIAGNOSTIC, SLUGS_SECTEURS_DIAGNOSTIC } from '@/lib/diagnostic-ia/secteurs'
import { lienQuestionnaire } from '@/lib/diagnostic-ia/messages'
import type { createAdminClient } from '@/lib/supabase/admin'
import { accrocheRh, apercuEmailRh, exemplesIa, MODELE_RH, origineContact, sujetRh, type VariablesRh } from './email-rh'
import { nomComparable, type Etape } from './regles'
import { ImportRhSchema, MajContactRhSchema, planifierImport, type LignePlan, type PlanImport, type ProspectRh } from './rh-regles'
import { creerDiagnostic, desinscritAilleurs, type Auteur, type Echec } from './service'

/**
 * Prospection RH côté serveur : import, mise à jour d'un contact et préparation de l'e-mail HTML.
 * Rien ici n'envoie quoi que ce soit : chaque message est inséré avec `validation_requise`.
 * L'appelant est contrôlé en amont (clé de l'agent ou requireAdmin).
 */

type Admin = ReturnType<typeof createAdminClient>
const maintenant = () => new Date().toISOString()
const auteurDe = (a: Auteur) => ({ auteur: a.type, auteur_id: a.type === 'equipe' ? a.id : null })
const PAGE = 1000

/** Toutes les lignes d'une table, page par page ; null si une lecture échoue. */
async function toutLire<T>(admin: Admin, table: 'company_profiles' | 'prospect_contacts', colonnes: string): Promise<T[] | null> {
  const lignes: T[] = []
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await admin.from(table).select(colonnes).order('id').range(debut, debut + PAGE - 1)
    if (error) return null
    const page = (data ?? []) as T[]
    lignes.push(...page)
    if (page.length < PAGE) return lignes
  }
}

const erreurs = (issues: { path: PropertyKey[]; message: string }[]) =>
  issues.slice(0, 5).map((i) => `${i.path.map(String).join('.') || 'corps'} (${i.message})`).join(' ; ')

// ---------- Import ----------

/**
 * Importe des contacts RH. `simulation` renvoie le même plan sans rien écrire. Rejouable : un contact
 * déjà connu ne change pas, une entreprise connue ne reçoit que le contact manquant.
 *
 * @example
 * const r = await importerRh(admin, corps, { simulation: true })
 */
export async function importerRh(admin: Admin, corps: unknown, opts: { simulation: boolean }): Promise<{ ok: true; plan: PlanImport } | Echec> {
  const lu = ImportRhSchema.safeParse(corps)
  if (!lu.success) return { ok: false, status: 400, error: `Données invalides : ${erreurs(lu.error.issues)}` }
  const [entreprises, contacts] = await Promise.all([
    toutLire<Parameters<typeof planifierImport>[1][number]>(admin, 'company_profiles', 'id, nom_entreprise, origine'),
    toutLire<Parameters<typeof planifierImport>[2][number]>(admin, 'prospect_contacts', 'id, company_id, nom, email, linkedin_url, desinscrit'),
  ])
  if (!entreprises || !contacts) return { ok: false, status: 500, error: 'Lecture de la base impossible.' }

  const plan = planifierImport(lu.data.prospects, entreprises, contacts)
  if (!opts.simulation) {
    // Entreprises créées par ce lot, pour y rattacher un second contact du même lot.
    const nouvelles = new Map<string, string>()
    for (const ligne of [...plan.crees, ...plan.completes]) {
      const cle = nomComparable(ligne.prospect.entreprise)
      const connue = ligne.entreprise_id ?? nouvelles.get(cle)
      const id = connue ?? (await creerEntrepriseRh(admin, ligne.prospect))
      if (!id) return { ok: false, status: 500, error: `Création impossible : ${ligne.entreprise}. Relancez l’import : ce qui est fait ne sera pas refait.` }
      if (!connue) nouvelles.set(cle, id)
      ligne.entreprise_id = id
      if (!(await ajouterContactRh(admin, id, ligne.prospect, lu.data.releve_le ?? null))) {
        return { ok: false, status: 500, error: `Contact non enregistré : ${ligne.entreprise}. Relancez l’import.` }
      }
    }
  }
  const publier = (lignes: LignePlan[]): LignePlan[] => lignes.map((l) => ({
      entreprise: l.entreprise,
      contact: l.contact,
      ...(l.raison ? { raison: l.raison } : {}),
      ...(l.entreprise_id ? { entreprise_id: l.entreprise_id } : {}),
      ...(l.proches ? { proches: l.proches } : {}),
    }))
  return {
    ok: true,
    plan: { crees: publier(plan.crees), completes: publier(plan.completes), inchanges: publier(plan.inchanges), a_verifier: publier(plan.a_verifier) },
  }
}

async function creerEntrepriseRh(admin: Admin, p: ProspectRh): Promise<string | null> {
  const { data, error } = await admin
    .from('company_profiles')
    .insert({
      nom_entreprise: p.entreprise,
      secteur: libelleSecteur(p.secteur_diagnostic),
      ville: p.ville,
      contact_nom: p.contact.nom,
      contact_email: p.contact.email,
      contact_phone: null,
      notes: 'Contact RH repéré sur LinkedIn (prospection RH).',
      origine: 'prospection',
      prospection_canal: 'rh_linkedin',
      prospection_etape: 'identifie',
      prospection_score: null,
      prospection_maj_le: maintenant(),
    })
    .select('id')
    .single()
  if (error || !data) {
    console.error(`[prospection-rh] création de l'entreprise impossible (${error?.code})`)
    return null
  }
  return (data as { id: string }).id
}

async function ajouterContactRh(admin: Admin, companyId: string, p: ProspectRh, releveLe: string | null): Promise<boolean> {
  const { data: deja, error: e0 } = await admin.from('prospect_contacts').select('id').eq('company_id', companyId).limit(1)
  if (e0) return false
  const { email_source_url, ...c } = p.contact
  const { error } = await admin.from('prospect_contacts').insert({
    company_id: companyId,
    ...c,
    email_source_url,
    source_url: p.contact.linkedin_url,
    source_date: releveLe,
    priorite: p.priorite,
    principal: !(deja as unknown[] | null)?.length,
  })
  if (error) {
    console.error(`[prospection-rh] contact impossible (${error.code})`)
    return false
  }
  // Trace dans le suivi ; son échec ne remet pas l'import en cause.
  await admin.from('prospection_actions').insert({
    company_id: companyId,
    canal: 'note',
    statut: 'fait',
    contenu: `Contact RH ajouté : ${p.contact.nom}, ${p.contact.fonction} (priorité ${p.priorite}).${p.note ? ` ${p.note}` : ''}`,
    auteur: 'agent',
    auteur_id: null,
  })
  return true
}

// ---------- Lecture ----------

interface MessageRh {
  canal: string
  statut: string
  created_at: string
  envoye_le: string | null
  validation_requise: boolean
  valide_le: string | null
}

export interface ContactRh {
  id: string
  company_id: string
  entreprise: string
  secteur: string | null
  /** Canal de l'entreprise : « rh_linkedin », ou autre si Jade la suivait déjà. */
  canal: string | null
  etape: Etape | null
  nom: string
  fonction: string | null
  priorite: 'A' | 'B' | 'C' | null
  linkedin_url: string | null
  email_connu: boolean
  email_statut: string | null
  email_origine: string | null
  email_cherche_le: string | null
  poste_statut: string | null
  en_poste_depuis: string | null
  desinscrit: boolean
  messages: MessageRh[]
  /** Derniers messages de l'entreprise à ses autres contacts : évite deux démarches à la fois. */
  autres_messages: { canal: string; statut: string; date: string }[]
  essai: { debut_le: string | null; fin_le: string | null } | null
  diagnostic: { statut: string; lien: string | null; reponses: number } | null
}

const COLONNES_RH =
  'id, company_id, nom, fonction, priorite, linkedin_url, email, email_statut, email_origine, email_cherche_le, poste_statut, en_poste_depuis, desinscrit, company_profiles(nom_entreprise, secteur, prospection_canal, prospection_etape)'
/** Un contact RH se reconnaît à ces informations, que seul ce parcours renseigne. */
const EST_RH = 'priorite.not.is.null,email_statut.not.is.null,poste_statut.not.is.null'

/** Tous les contacts RH avec leurs messages, leur essai et le diagnostic de leur entreprise ; sans adresse e-mail. Null si une lecture échoue. */
export async function lireContactsRh(admin: Admin): Promise<ContactRh[] | null> {
  const { data, error } = await admin.from('prospect_contacts').select(COLONNES_RH).or(EST_RH).order('created_at').limit(PAGE)
  if (error) return null
  type Ligne = Omit<ContactRh, 'email_connu' | 'entreprise' | 'secteur' | 'canal' | 'etape' | 'messages' | 'autres_messages' | 'essai' | 'diagnostic'> & {
    email: string | null
    company_profiles: { nom_entreprise: string; secteur: string | null; prospection_canal: string | null; prospection_etape: Etape | null } | null
  }
  const lignes = (data ?? []) as unknown as Ligne[]
  if (!lignes.length) return []
  const entreprises = [...new Set(lignes.map((l) => l.company_id))]
  const [actions, essais, diagnostics] = await Promise.all([
    admin
      .from('prospection_actions')
      .select('company_id, contact_id, canal, statut, created_at, envoye_le, validation_requise, valide_le')
      .in('company_id', entreprises)
      .in('canal', ['email', 'whatsapp', 'linkedin'])
      .order('created_at', { ascending: false })
      .limit(PAGE),
    admin.from('prospect_essais').select('contact_id, debut_le, fin_le').in('contact_id', lignes.map((l) => l.id)),
    admin
      .from('company_diagnostics')
      .select('company_id, statut, code, company_diagnostic_responses(count)')
      .in('company_id', entreprises)
      .order('created_at', { ascending: false }),
  ])
  if (actions.error || essais.error || diagnostics.error) return null
  const messages = (actions.data ?? []) as (MessageRh & { company_id: string; contact_id: string | null })[]
  const parContact = new Map(((essais.data ?? []) as { contact_id: string; debut_le: string | null; fin_le: string | null }[]).map((e) => [e.contact_id, e]))
  const diags = (diagnostics.data ?? []) as unknown as { company_id: string; statut: string; code: string | null; company_diagnostic_responses?: { count: number }[] }[]
  return lignes.map(({ email, company_profiles: e, ...l }) => {
    const essai = parContact.get(l.id)
    const d = diags.find((x) => x.company_id === l.company_id)
    return {
      ...l,
      entreprise: e?.nom_entreprise ?? 'Entreprise',
      secteur: e?.secteur ?? null,
      canal: e?.prospection_canal ?? null,
      etape: e?.prospection_etape ?? null,
      email_connu: Boolean(email),
      messages: messages.filter((m) => m.contact_id === l.id).map((m) => ({
          canal: m.canal,
          statut: m.statut,
          created_at: m.created_at,
          envoye_le: m.envoye_le,
          validation_requise: m.validation_requise,
          valide_le: m.valide_le,
        })),
      autres_messages: messages
        .filter((m) => m.company_id === l.company_id && m.contact_id !== l.id && m.statut !== 'annule')
        .slice(0, 3)
        .map((m) => ({ canal: m.canal, statut: m.statut, date: m.envoye_le ?? m.created_at })),
      essai: essai ? { debut_le: essai.debut_le, fin_le: essai.fin_le } : null,
      diagnostic: d ? { statut: d.statut, lien: d.code ? lienQuestionnaire(d.code) : null, reponses: d.company_diagnostic_responses?.[0]?.count ?? 0 } : null,
    }
  })
}

export interface CompteursRh {
  contacts: number
  emails_trouves: number
  envoyes: number
  diagnostics_avec_reponses: number
  essais_ouverts: number
  rendez_vous: number
}

/** Chiffres de la prospection RH : contacts joints par e-mail, essais commencés, et par entreprise diagnostics et rendez-vous. */
export function compteursRh(contacts: ContactRh[]): CompteursRh {
  const entreprises = (garder: (c: ContactRh) => boolean) => new Set(contacts.filter(garder).map((c) => c.company_id)).size
  return {
    contacts: contacts.length,
    emails_trouves: contacts.filter((c) => c.email_connu).length,
    envoyes: contacts.filter((c) => c.messages.some((m) => m.canal === 'email' && m.statut === 'envoye')).length,
    diagnostics_avec_reponses: entreprises((c) => (c.diagnostic?.reponses ?? 0) > 0),
    essais_ouverts: contacts.filter((c) => c.essai?.debut_le).length,
    rendez_vous: entreprises((c) => c.etape === 'rdv'),
  }
}

// ---------- Mise à jour d'un contact ----------

interface ContactComplet {
  id: string
  company_id: string
  nom: string
  fonction: string | null
  email: string | null
  whatsapp: string | null
  linkedin_url: string | null
  source_url: string
  priorite: string | null
  email_statut: string | null
  email_origine: string | null
  email_source_url: string | null
  poste_statut: string | null
  desinscrit: boolean
}

async function lireContact(admin: Admin, id: string): Promise<ContactComplet | null> {
  const { data } = await admin
    .from('prospect_contacts')
    .select('id, company_id, nom, fonction, email, whatsapp, linkedin_url, source_url, priorite, email_statut, email_origine, email_source_url, poste_statut, desinscrit')
    .eq('id', id)
    .maybeSingle()
  const c = data as ContactComplet | null
  return c && (c.priorite || c.email_statut || c.poste_statut) ? c : null
}

const INTROUVABLE: Echec = { ok: false, status: 404, error: 'Contact RH introuvable.' }
const DESINSCRIT: Echec = { ok: false, status: 409, error: 'Contact désinscrit : plus aucune démarche possible.' }

/**
 * Résultat d'une recherche d'adresse ou d'une vérification de poste par l'agent. Un poste confirmé
 * par l'équipe ne se modifie plus ici. Changer l'adresse fait tomber la validation des messages en attente.
 */
export async function majContactRh(admin: Admin, contactId: string, corps: unknown): Promise<{ ok: true } | Echec> {
  const lu = MajContactRhSchema.safeParse(corps)
  if (!lu.success) return { ok: false, status: 400, error: `Données invalides : ${erreurs(lu.error.issues)}` }
  const contact = await lireContact(admin, contactId)
  if (!contact) return INTROUVABLE
  if (contact.desinscrit) return DESINSCRIT
  const m = lu.data
  if (m.poste_statut && ['confirme', 'parti'].includes(contact.poste_statut ?? '')) {
    return { ok: false, status: 409, error: 'L’équipe a déjà tranché sur ce poste.' }
  }
  if (contact.email && !m.email && m.email_statut) return { ok: false, status: 409, error: 'Une adresse est déjà connue pour ce contact.' }
  const valeurs = {
    ...m,
    ...(m.email ? { email_source_url: m.email_source_url ?? null } : {}),
    ...(m.email_statut ? { email_cherche_le: maintenant() } : {}),
  }
  const { error } = await admin.from('prospect_contacts').update(valeurs).eq('id', contactId).eq('desinscrit', false)
  if (error) return { ok: false, status: 500, error: 'Mise à jour impossible.' }

  if (m.email && m.email !== contact.email) {
    const origine = origineContact({ ...contact, ...valeurs, email_origine: m.email_origine ?? null })
    const { data } = await admin.from('prospection_actions').select('id, variables').eq('contact_id', contactId).in('statut', ['a_valider', 'echec'])
    for (const a of (data ?? []) as { id: string; variables: Record<string, unknown> | null }[]) {
      await admin
        .from('prospection_actions')
        .update({ valide_le: null, valide_par: null, ...(a.variables ? { variables: { ...a.variables, origine_contact: origine } } : {}) })
        .eq('id', a.id)
        .in('statut', ['a_valider', 'echec'])
    }
  }
  return { ok: true }
}

// ---------- Préparation de l'e-mail ----------

/**
 * Prépare l'e-mail HTML d'un contact RH, avec le diagnostic de son entreprise s'il n'existe pas encore.
 * Le message attend la validation de Franck ; aucun lien n'est créé ici. `refaire` remplace un message
 * annulé ou en attente, jamais un message envoyé.
 *
 * @example
 * await preparerEmailRh(admin, contactId, { type: 'agent' })
 */
export async function preparerEmailRh(
  admin: Admin,
  contactId: string,
  auteur: Auteur,
  opts: { refaire?: boolean } = {},
): Promise<{ ok: true; action_id: string } | Echec> {
  const refuser = (error: string): Echec => ({ ok: false, status: 409, error })
  const contact = await lireContact(admin, contactId)
  if (!contact) return INTROUVABLE
  if (contact.desinscrit) return DESINSCRIT
  const ailleurs = await desinscritAilleurs(admin, contact)
  if (ailleurs === null) return { ok: false, status: 500, error: 'Vérification des désinscriptions impossible.' }
  if (ailleurs) return DESINSCRIT
  if (!contact.email) return refuser('Aucune adresse e-mail pour ce contact.')
  if (contact.poste_statut === 'a_confirmer') return refuser('Le poste est à confirmer avant de préparer un e-mail.')
  if (contact.poste_statut === 'parti') return refuser('Ce contact a changé de poste.')

  const { data: e } = await admin.from('company_profiles').select('id, nom_entreprise, secteur, ville, prospection_etape').eq('id', contact.company_id).eq('origine', 'prospection').maybeSingle()
  const entreprise = e as { id: string; nom_entreprise: string; secteur: string | null; ville: string | null; prospection_etape: Etape | null } | null
  if (!entreprise) return INTROUVABLE
  if (entreprise.prospection_etape === 'gagne' || entreprise.prospection_etape === 'perdu') return refuser('Le dossier de cette entreprise est clos.')

  const { data: deja, error: eDeja } = await admin.from('prospection_actions').select('id, statut').eq('contact_id', contactId).in('canal', ['email', 'whatsapp'])
  if (eDeja) return { ok: false, status: 500, error: 'Lecture du suivi impossible.' }
  const messages = (deja ?? []) as { id: string; statut: string }[]
  if (messages.some((m) => m.statut === 'envoye' || m.statut === 'en_cours')) return refuser('Un message est déjà parti à ce contact.')
  if (messages.length && !opts.refaire) return refuser('Un message existe déjà pour ce contact.')

  const accroche = accrocheRh(contact.fonction, entreprise.nom_entreprise)
  if (!accroche) return refuser('La fonction n’indique ni les ressources humaines ni la formation.')
  const origine = origineContact(contact)
  if (!origine) return refuser('L’origine de l’adresse est inconnue : indiquez-la avant de préparer l’e-mail.')

  const { data: d, error: eDiag } = await admin
    .from('company_diagnostics')
    .select('id, statut, fiche')
    .eq('company_id', entreprise.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (eDiag) return { ok: false, status: 500, error: 'Lecture du diagnostic impossible.' }
  const diagnostic = d as { id: string; statut: string; fiche: { secteur?: string } | null } | null
  if (diagnostic?.statut === 'clos') return refuser('Le diagnostic de cette entreprise est clos : le lien de l’e-mail ne servirait à rien.')
  const secteur = diagnostic?.fiche?.secteur ?? SECTEURS_DIAGNOSTIC.find((s) => s.label === entreprise.secteur)?.slug ?? 'autre'

  const variables: VariablesRh = {
    entreprise: entreprise.nom_entreprise,
    contact_nom: contact.nom,
    accroche,
    exemples_ia: exemplesIa(secteur),
    origine_contact: origine,
  }
  const objet = sujetRh(entreprise.nom_entreprise)
  const apercu = apercuSur(variables, objet)
  if (!apercu) return refuser('L’e-mail ne peut pas être composé avec ces informations.')

  if (!diagnostic) {
    const fiche = lireFicheProspect(
      {
        nom: entreprise.nom_entreprise,
        secteur,
        activite: libelleSecteur(secteur),
        ville: entreprise.ville ?? '',
        departements: departementsParSecteur(secteur),
        suite: 'inconnu',
        licence_ia: 'inconnu',
        contact: { nom: contact.nom, email: contact.email, telephone: null },
      },
      SLUGS_SECTEURS_DIAGNOSTIC,
    )
    if (!fiche.ok || !(await creerDiagnostic(admin, entreprise.id, fiche.fiche))) return { ok: false, status: 500, error: 'Création du diagnostic impossible.' }
  }
  if (opts.refaire) await admin.from('prospection_actions').update({ statut: 'annule' }).eq('contact_id', contactId).in('canal', ['email', 'whatsapp']).in('statut', ['a_valider', 'echec'])

  const { data: cree, error } = await admin
    .from('prospection_actions')
    .insert({
      company_id: entreprise.id,
      contact_id: contactId,
      canal: 'email',
      statut: 'a_valider',
      objet,
      contenu: apercu,
      modele: MODELE_RH,
      variables,
      validation_requise: true,
      ...auteurDe(auteur),
    })
    .select('id')
    .single()
  if (error || !cree) return { ok: false, status: 500, error: 'Enregistrement du message impossible.' }
  return { ok: true, action_id: (cree as { id: string }).id }
}

function apercuSur(variables: VariablesRh, objet: string): string | null {
  try {
    return apercuEmailRh(variables, objet).texte
  } catch {
    return null
  }
}
