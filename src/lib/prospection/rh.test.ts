import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { admin, base, nouvelId, viderBase, type Ligne } from './base-memoire.test-helper'

const envois = vi.hoisted(() => ({ email: [] as Record<string, unknown>[], whatsapp: 0 }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require-admin', () => ({ requireAdmin: async () => ({ userId: 'admin-1', role: 'admin' }) }))
vi.mock('@/lib/security/rate-limit', async (original) => ({ ...(await original<typeof import('@/lib/security/rate-limit')>()), consumeRateLimit: async () => true }))
vi.mock('@/lib/email/send', () => ({ sendEmail: async (m: Record<string, unknown>) => (envois.email.push(m), true) }))
vi.mock('@/lib/whatsapp', async (original) => ({ ...(await original<typeof import('@/lib/whatsapp')>()), sendWhatsApp: async () => (envois.whatsapp++, true) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ ...(admin as object), auth: { admin: { getUserById: async () => ({ data: { user: { email: 'moi@equipe.test' } } }) } } }),
}))

import { POST as ouvrir } from '@/app/(public)/essai/[jeton]/ouvrir/route'
import { POST as envoyerFile } from '@/app/api/agent/prospection/envoyer/route'
import { POST as suivre } from '@/app/api/agent/prospection/[id]/route'
import { POST as importerRoute } from '@/app/api/agent/prospection/rh/route'
import { POST as majRoute } from '@/app/api/agent/prospection/rh/[contactId]/route'
import { tachesCourriers } from '@/lib/admin/taches'
import { envoyerMessage, envoyerTestEmailRh, modifierEmailRh, modifierMessage, signalerDepart, validerEtEnvoyer } from './admin-actions'
import { LIEN_A_VENIR } from './email-rh'
import { etatEssaiProspect } from './essais'
import { compteursRh, importerRh, lireContactsRh, majContactRh, preparerEmailRh } from './rh'
import { nomsProches } from './rh-regles'
import { desinscrire, envoyerAction, envoyerEnAttente, suivreProspect } from './service'

const CLE = 'k'.repeat(40)
const MARDI_10H = new Date('2027-01-05T09:00:00Z')
const VALIDATION = { ok: false, error: 'Attend la validation de Franck.' }

const prospect = (p: Ligne = {}, contact: Ligne = {}) => ({
  priorite: 'A', entreprise: 'Exemple Banque', secteur_diagnostic: 'banque-assurance', ville: null, note: null, ...p,
  contact: {
    nom: 'Awa Test', fonction: 'Directrice des ressources humaines', email: 'awa@exemple.test', email_statut: 'verifie', email_origine: 'service',
    linkedin_url: 'https://www.linkedin.com/in/awa-t%C3%A9st-1', en_poste_depuis: '2024-01', poste_statut: 'affiche_actuel', ...contact,
  },
})
const SANS_EMAIL = { email: null, email_statut: 'a_chercher', email_origine: null }
const importer = async (...prospects: Ligne[]) => {
  const r = await importerRh(admin, { version: 1, releve_le: '2026-12-25', prospects }, { simulation: false })
  if (!r.ok) throw new Error(r.error)
  return r.plan
}
const contact = (i = 0) => base.prospect_contacts[i] as Ligne & { id: string }
const message = () => base.prospection_actions.find((a) => a.canal === 'email') as Ligne & { id: string }
const requete = (corps: unknown, url = 'https://site.test/api') =>
  new Request(url, { method: 'POST', headers: { authorization: `Bearer ${CLE}` }, body: JSON.stringify(corps) })
const params = <T,>(p: T) => ({ params: Promise.resolve(p) })
const studiaLive = (status = 200) =>
  vi.fn(async (_u: string, init: { body: string }) =>
    new Response(JSON.stringify({ url: 'https://live.test/entree?t=abc', acces_jusqua: JSON.parse(init.body).acces_jusqua }), { status }))
const preparer = async () => {
  await importer(prospect())
  const r = await preparerEmailRh(admin, contact().id, { type: 'agent' })
  if (!r.ok) throw new Error(r.error)
}

beforeEach(() => {
  viderBase()
  envois.email = []
  envois.whatsapp = 0
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MARDI_10H)
  vi.stubEnv('AGENT_PROSPECTION_KEY', CLE)
  vi.stubEnv('PROSPECTION_EMAIL_FROM', 'Jade <jade@site.test>')
  vi.stubEnv('PROSPECTION_ENVOI_AUTO', '')
  vi.stubEnv('STUDIA_LIVE_URL', 'https://live.test')
  vi.stubEnv('STUDIA_LINK_SECRET', 's'.repeat(40))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('verrou de validation', () => {
  it('rien ne part sans validation, même en heures ouvrées, avec l’envoi automatique et `force`', async () => {
    await preparer()
    expect(message()).toMatchObject({ statut: 'a_valider', validation_requise: true, valide_le: null })
    expect((await envoyerEnAttente(admin)).envoyes).toBe(0)
    expect((await envoyerFile(requete({}))).status).toBe(200)
    expect(await envoyerAction(admin, message().id, { force: true })).toEqual(VALIDATION)
    expect(await envoyerMessage(message().id)).toEqual(VALIDATION)
    expect(envois.email).toHaveLength(0)
    expect(message().statut).toBe('a_valider')
    expect(base.prospect_essais ?? []).toHaveLength(0)
  })

  it('verrouille aussi une relance écrite par le suivi ordinaire, que l’agent ne peut pas valider', async () => {
    await importer(prospect())
    const corps = { messages: [{ canal: 'email', objet: 'Relance', contenu: 'Bonjour', valide_le: '2027-01-01T00:00:00Z', valide_par: 'x', validation_requise: false }], valide_le: '2027-01-01T00:00:00Z' }
    expect((await suivre(requete(corps), params({ id: contact().company_id as string }))).status).toBe(200)
    expect(message()).toMatchObject({ validation_requise: true, valide_le: null, valide_par: null, statut: 'a_valider' })
    const r = await majRoute(requete({ valide_le: '2027-01-01T00:00:00Z' }), params({ contactId: contact().id }))
    expect(r.status).toBe(400)
    expect(envois.email).toHaveLength(0)
  })

  it('verrouille le contact RH ajouté à une entreprise que Jade suit déjà', async () => {
    base.company_profiles = [{ id: nouvelId(), nom_entreprise: 'Exemple Banque SA', origine: 'prospection', prospection_canal: 'jade', prospection_etape: 'contacte' }]
    await importer(prospect())
    await suivreProspect(admin, contact().company_id as string, { messages: [{ canal: 'whatsapp', contenu: 'Bonjour', contact_id: contact().id }] }, { type: 'agent' })
    expect(base.prospection_actions.find((a) => a.canal === 'whatsapp')).toMatchObject({ validation_requise: true })
    expect(envois.whatsapp).toBe(0)
  })

  it('enregistre une étape, une note et un message dans le même appel', async () => {
    await importer(prospect())
    const corps = { etape: 'contacte', note: 'Relance J+8', messages: [{ canal: 'email', objet: 'Relance', contenu: 'Bonjour' }] }
    expect((await suivre(requete(corps), params({ id: contact().company_id as string }))).status).toBe(200)
    expect(base.prospection_actions.find((a) => a.contenu === 'Relance J+8')).toMatchObject({ canal: 'note', validation_requise: false })
    expect(message()).toMatchObject({ objet: 'Relance', validation_requise: true })
  })

  it('« Valider et envoyer » trace qui a validé, puis envoie texte et HTML avec de vrais liens', async () => {
    await preparer()
    expect(message().contenu).toContain(LIEN_A_VENIR)
    expect(await validerEtEnvoyer(message().id)).toEqual({ ok: true })
    expect(message()).toMatchObject({ statut: 'envoye', valide_par: 'admin-1', valide_le: MARDI_10H.toISOString() })
    const mail = envois.email[0] as { to: string; subject: string; text: string; html: string; headers: Record<string, string> }
    expect(mail).toMatchObject({ to: 'awa@exemple.test', subject: 'Exemple Banque : par où commencer avec l’IA ?' })
    for (const corps of [mail.text, mail.html]) {
      expect(corps).toContain(`/d/${base.company_diagnostics[0].code}`)
      expect(corps).toContain(`/essai/${base.prospect_essais[0].jeton}`)
      expect(corps).toContain('/desinscription?c=')
      expect(corps).toContain('service de recherche de contacts')
      expect(corps).not.toContain(LIEN_A_VENIR)
    }
    expect(mail.text.match(/^--$/gm)).toHaveLength(1)
    expect(mail.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(base.company_profiles[0].prospection_etape).toBe('contacte')
  })

  it('une correction ou une nouvelle adresse efface la validation', async () => {
    await preparer()
    const valider = () => Object.assign(message(), { valide_le: MARDI_10H.toISOString(), valide_par: 'admin-1' })
    valider()
    expect(await modifierEmailRh(message().id, 'Nouvel objet', 'Nouvelle accroche.')).toEqual({ ok: true })
    expect(message()).toMatchObject({ valide_le: null, valide_par: null, objet: 'Nouvel objet', contenu: expect.stringContaining('Nouvelle accroche.') })
    valider()
    expect(await modifierMessage(message().id, 'x', 'texte simple')).toMatchObject({ ok: false })
    expect(await majContactRh(admin, contact().id, { email: 'autre@exemple.test', email_statut: 'verifie', email_origine: 'publie', email_source_url: 'https://exemple.test/equipe' })).toEqual({ ok: true })
    expect(message()).toMatchObject({ valide_le: null, variables: { origine_contact: expect.stringContaining('exemple.test') } })
    expect(envois.email).toHaveLength(0)
  })

  it('sans liaison Studia Live, l’e-mail validé reste en attente avec la raison', async () => {
    await preparer()
    vi.stubEnv('STUDIA_LINK_SECRET', '')
    expect(await validerEtEnvoyer(message().id)).toMatchObject({ ok: false, error: expect.stringContaining('essai') })
    expect(message().statut).toBe('a_valider')
    expect(envois.email).toHaveLength(0)
  })

  it('le test ne part qu’à l’admin connecté, sans lien réel ni validation', async () => {
    await preparer()
    expect(await envoyerTestEmailRh(message().id, 'Objet', 'Accroche.')).toEqual({ ok: true })
    expect(envois.email.map((m) => m.to)).toEqual(['moi@equipe.test'])
    expect(envois.email[0].text).toContain(LIEN_A_VENIR)
    expect(message()).toMatchObject({ statut: 'a_valider', valide_le: null })
    expect(base.prospect_essais ?? []).toHaveLength(0)
  })
})

describe('désinscription et départ', () => {
  it('un contact désinscrit n’est ni préparé, ni validé, ni contacté, même recréé ailleurs', async () => {
    await preparer()
    const enAttente = message()
    await desinscrire(admin, contact().id)
    expect(enAttente.statut).toBe('annule')
    enAttente.statut = 'a_valider'
    expect(await validerEtEnvoyer(enAttente.id)).toEqual({ ok: false, error: 'Contact désinscrit.' })
    expect(await preparerEmailRh(admin, contact().id, { type: 'agent' }, { refaire: true })).toMatchObject({ ok: false, status: 409 })
    for (const canal of ['email', 'whatsapp', 'linkedin']) {
      expect(await suivreProspect(admin, contact().company_id as string, { messages: [{ canal, contenu: 'x' }] }, { type: 'agent' })).toMatchObject({ ok: false, status: 409 })
    }
    expect(await importer(prospect({ entreprise: 'Autre Société' }))).toMatchObject({ crees: [], inchanges: [{ raison: expect.stringContaining('désinscrit') }] })
    // La même adresse, enregistrée sous une autre fiche.
    base.prospect_contacts.push({ ...contact(), id: nouvelId(), desinscrit: false, linkedin_url: null })
    expect(await preparerEmailRh(admin, contact(1).id, { type: 'agent' })).toMatchObject({ ok: false, status: 409 })
    expect(envois.email).toHaveLength(0)
  })

  it('« A changé de poste » annule les messages en attente', async () => {
    await preparer()
    expect(await signalerDepart(contact().id)).toEqual({ ok: true })
    expect(contact().poste_statut).toBe('parti')
    expect(message().statut).toBe('annule')
    expect(await preparerEmailRh(admin, contact().id, { type: 'agent' }, { refaire: true })).toMatchObject({ ok: false })
  })
})

describe('import', () => {
  it('garde à null ce qui est inconnu et ne crée ni diagnostic, ni message, ni courrier', async () => {
    const plan = await importer(prospect({}, SANS_EMAIL))
    expect(plan.crees).toHaveLength(1)
    expect(base.company_profiles[0]).toMatchObject({ origine: 'prospection', prospection_canal: 'rh_linkedin', prospection_etape: 'identifie', prospection_score: null, ville: null, contact_phone: null, contact_email: null })
    expect(contact()).toMatchObject({ email: null, whatsapp: null, source_url: contact().linkedin_url, source_date: '2026-12-25', principal: true, priorite: 'A' })
    expect(base.company_diagnostics ?? []).toHaveLength(0)
    expect(base.prospection_actions.map((a) => a.canal)).toEqual(['note'])
    expect(tachesCourriers(base.company_profiles as never, new Set(), MARDI_10H)).toEqual([])
  })

  it('la simulation n’écrit rien ; le même fichier importé deux fois ne change rien', async () => {
    const lot = [prospect(), prospect({ entreprise: 'Société Zeta' }, { ...SANS_EMAIL, nom: 'Bo Test', linkedin_url: 'https://ga.linkedin.com/in/bo/?trk=1' })]
    const simulation = await importerRoute(requete({ releve_le: '2026-12-25', prospects: lot }, 'https://site.test/api?simulation=1'))
    expect(await simulation.json()).toMatchObject({ simulation: true, crees: [{ entreprise: 'Exemple Banque' }, { entreprise: 'Société Zeta' }], completes: [], inchanges: [], a_verifier: [] })
    expect(base.company_profiles ?? []).toHaveLength(0)
    await importer(...lot)
    const avant = structuredClone(base)
    lot[1].contact.linkedin_url = 'https://www.linkedin.com/in/bo'
    expect(await importer(...lot)).toMatchObject({ crees: [], completes: [], inchanges: [{}, {}], a_verifier: [] })
    expect(base).toEqual(avant)
  })

  it('complète une entreprise connue sans toucher à son dossier', async () => {
    const connue = { id: nouvelId(), nom_entreprise: 'EXEMPLE BANQUE SA', origine: 'prospection', prospection_canal: null, prospection_etape: 'rdv', prospection_score: 80, notes: 'n', prospection_brief: { resume: 'r' } }
    base.company_profiles = [{ ...connue }]
    base.prospect_contacts = [{ id: nouvelId(), company_id: connue.id, nom: 'Ancien', email: 'a@x.test', linkedin_url: null, desinscrit: false, principal: true }]
    expect(await importer(prospect())).toMatchObject({ completes: [{ entreprise_id: connue.id }], crees: [] })
    expect(base.company_profiles).toEqual([connue])
    expect(contact(1)).toMatchObject({ company_id: connue.id, principal: false })
  })

  it('laisse à vérifier les noms proches, les clients et les références', async () => {
    const id = nouvelId()
    base.company_profiles = [
      { id, nom_entreprise: 'Exemple Banque Gabon', origine: 'prospection' },
      { id: nouvelId(), nom_entreprise: 'Client Un', origine: null },
    ]
    const autre = (nom: string) => prospect({ entreprise: nom }, { ...SANS_EMAIL, linkedin_url: `https://www.linkedin.com/in/${nom.replace(/\W/g, '')}` })
    const plan = await importer(prospect(), autre('Client Un'), autre('SOBRAGA'), autre('Caistab Gabon'))
    expect(plan.a_verifier).toMatchObject([{ proches: [{ id, nom: 'Exemple Banque Gabon' }] }, {}, {}, {}])
    expect(base.prospect_contacts ?? []).toHaveLength(0)
    // Réponse de Franck, puis nouvel import sans la réponse.
    expect(await importer(prospect({ decision: { entreprise_id: id } }))).toMatchObject({ completes: [{ entreprise_id: id }] })
    expect(await importer(prospect())).toMatchObject({ inchanges: [{ entreprise_id: id }], a_verifier: [] })
  })

  it('ne crée pas deux fois une personne du même nom sous un autre profil', async () => {
    await importer(prospect())
    const id = (base.company_profiles[0] as Ligne & { id: string }).id
    const homonyme = (p: Ligne = {}) => prospect(p, { ...SANS_EMAIL, linkedin_url: 'https://www.linkedin.com/in/awa-autre' })
    expect(await importer(homonyme())).toMatchObject({ crees: [], completes: [], a_verifier: [{}] })
    expect(await importer(homonyme({ decision: { entreprise_id: id } }))).toMatchObject({ inchanges: [{ entreprise_id: id }], a_verifier: [] })
    expect(base.prospect_contacts).toHaveLength(1)
  })

  it('refuse une adresse sans origine et un appel sans clé', async () => {
    expect(await importerRh(admin, { prospects: [prospect({}, { email_origine: null })] }, { simulation: true })).toMatchObject({ ok: false, status: 400 })
    expect((await importerRoute(new Request('https://site.test/api', { method: 'POST', body: '{}' }))).status).toBe(401)
  })
})

it('rapproche les noms voisins et seulement eux', () => {
  expect(nomsProches('Zeta Telecom', 'Zeta Africa Gabon Télécom')).toBe(true)
  expect(nomsProches('CNEX', 'Caisse nationale d’exemple xylophone')).toBe(true)
  expect(nomsProches('Banque Alpha', 'Banque Beta')).toBe(false)
})

describe('préparation', () => {
  it('crée le diagnostic du secteur sans effectif, et une seule fois', async () => {
    await preparer()
    const fiche = base.company_diagnostics[0].fiche as { departements: { label: string; effectif: null }[]; contact: Ligne }
    expect(fiche.departements.map((d) => d.label)).toContain('Qualité et conformité')
    expect(fiche.departements.every((d) => d.effectif === null)).toBe(true)
    expect(fiche.contact.telephone).toBeNull()
    expect(await preparerEmailRh(admin, contact().id, { type: 'agent' })).toMatchObject({ ok: false, status: 409 })
    expect(await preparerEmailRh(admin, contact().id, { type: 'agent' }, { refaire: true })).toMatchObject({ ok: true })
    expect(base.company_diagnostics).toHaveLength(1)
  })
  it('refuse un poste à confirmer ou une adresse absente', async () => {
    await importer(prospect({}, { poste_statut: 'a_confirmer' }), prospect({ entreprise: 'Société Zeta' }, { ...SANS_EMAIL, linkedin_url: 'https://www.linkedin.com/in/bo' }))
    for (const i of [0, 1]) expect(await preparerEmailRh(admin, contact(i).id, { type: 'agent' })).toMatchObject({ ok: false, status: 409 })
  })
})

describe('essai de 48 h', () => {
  const envoyer = async () => {
    await preparer()
    await validerEtEnvoyer(message().id)
    return base.prospect_essais[0] as Ligne & { jeton: string }
  }
  it('dure exactement 48 h à partir du POST, et ne repart pas', async () => {
    const essai = await envoyer()
    expect(essai.debut_le).toBeNull()
    vi.stubGlobal('fetch', studiaLive())
    const r = await ouvrir(new Request('https://site.test', { method: 'POST' }), params({ jeton: essai.jeton }))
    expect([r.status, r.headers.get('location')]).toEqual([303, 'https://live.test/entree?t=abc'])
    expect(new Date(essai.fin_le as string).getTime() - new Date(essai.debut_le as string).getTime()).toBe(48 * 3_600_000)
    vi.setSystemTime(new Date(MARDI_10H.getTime() + 48 * 3_600_000 + 1))
    const apres = await ouvrir(new Request('https://site.test', { method: 'POST' }), params({ jeton: essai.jeton }))
    expect(apres.headers.get('location')).toBe(`/essai/${essai.jeton}?erreur=1`)
    expect((await lireContactsRh(admin))?.[0].essai?.debut_le).toBe(MARDI_10H.toISOString())
    expect(compteursRh((await lireContactsRh(admin))!)).toEqual({ contacts: 1, emails_trouves: 1, envoyes: 1, diagnostics_avec_reponses: 0, essais_ouverts: 1, rendez_vous: 0 })
  })
  it('Studia Live en panne : les 48 h ne partent pas ; jamais commencé : expire après 30 jours', async () => {
    const essai = await envoyer()
    vi.stubGlobal('fetch', studiaLive(500))
    await ouvrir(new Request('https://site.test', { method: 'POST' }), params({ jeton: essai.jeton }))
    expect(essai.debut_le).toBeNull()
    const e = { fin_le: null, created_at: MARDI_10H.toISOString() }
    expect(etatEssaiProspect(e, new Date('2027-02-04T08:00:00Z'))).toBe('pret')
    expect(etatEssaiProspect(e, new Date('2027-02-04T10:00:00Z'))).toBe('expire')
  })
  it('la route n’accepte que POST', async () => {
    expect(await import('@/app/(public)/essai/[jeton]/ouvrir/route')).not.toHaveProperty('GET')
  })
})
