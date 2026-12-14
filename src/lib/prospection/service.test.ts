import { beforeEach, describe, expect, it, vi } from 'vitest'

// ---------- Base en mémoire (sous-ensemble du client Supabase utilisé par le service) ----------

type Ligne = Record<string, unknown>
const base: Record<string, Ligne[]> = {}
let suivant = 0
const nouvelId = () => `00000000-0000-4000-8000-${String(++suivant).padStart(12, '0')}`

function requete(table: string) {
  const filtres: ((l: Ligne) => boolean)[] = []
  let operation: { type: 'select' } | { type: 'insert'; lignes: Ligne[] } | { type: 'update'; valeurs: Ligne } = { type: 'select' }
  let limite: number | null = null
  let ordre: { col: string; asc: boolean } | null = null
  const lignes = () => (base[table] ??= [])
  const executer = () => {
    if (operation.type === 'insert') {
      const crees = operation.lignes.map((l) => ({ id: nouvelId(), created_at: new Date().toISOString(), updated_at: 't0', ...l }))
      lignes().push(...crees)
      return crees
    }
    let res = lignes().filter((l) => filtres.every((f) => f(l)))
    if (operation.type === 'update') {
      for (const l of res) Object.assign(l, operation.valeurs, table === 'company_diagnostics' ? { updated_at: `t${++suivant}` } : {})
    }
    if (ordre) {
      const { col, asc } = ordre
      res = [...res].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1))
    }
    return limite === null ? res : res.slice(0, limite)
  }
  const q = {
    select: () => q,
    insert: (v: Ligne | Ligne[]) => ((operation = { type: 'insert', lignes: Array.isArray(v) ? v : [v] }), q),
    update: (v: Ligne) => ((operation = { type: 'update', valeurs: v }), q),
    eq: (c: string, v: unknown) => (filtres.push((l) => l[c] === v), q),
    neq: (c: string, v: unknown) => (filtres.push((l) => l[c] !== v), q),
    in: (c: string, v: unknown[]) => (filtres.push((l) => v.includes(l[c])), q),
    gte: (c: string, v: string) => (filtres.push((l) => typeof l[c] === 'string' && (l[c] as string) >= v), q),
    order: (col: string, o?: { ascending?: boolean }) => ((ordre = { col, asc: o?.ascending !== false }), q),
    limit: (n: number) => ((limite = n), q),
    single: async () => {
      const r = executer()
      return r.length ? { data: r[0], error: null } : { data: null, error: { code: 'PGRST116' } }
    },
    maybeSingle: async () => ({ data: executer()[0] ?? null, error: null }),
    then: (ok: (r: { data: Ligne[]; error: null }) => unknown) => Promise.resolve({ data: executer(), error: null }).then(ok),
  }
  return q
}
const admin = { from: requete } as never

// ---------- Dépendances externes ----------

const envois = vi.hoisted(() => ({ email: [] as Record<string, unknown>[], whatsapp: [] as [string, string][], quota: true, emailOk: true }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin }))
vi.mock('@/lib/security/rate-limit', () => ({ consumeRateLimit: async () => envois.quota }))
vi.mock('@/lib/email/send', () => ({ sendEmail: async (m: Record<string, unknown>) => (envois.email.push(m), envois.emailOk) }))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: async (p: string, t: string) => (envois.whatsapp.push([p, t]), true) }))

import { creerProspect, desinscrire, envoyerAction, envoyerEnAttente, lireProspects, suivreProspect } from './service'
import { REPERE_LIEN } from './regles'

const CREATION = {
  fiche: {
    nom: 'Brasserie du Nord',
    secteur: 'industrie',
    activite: 'Brasserie',
    ville: 'Libreville',
    departements: [
      { label: 'Comptabilité', famille: 'finance', effectif: 8 },
      { label: 'Ressources humaines', famille: 'rh', effectif: 4 },
    ],
    suite: 'm365',
    licence_ia: 'aucune',
    logiciels: '',
    contact: { nom: 'Awa Ndong', email: 'drh@brasserie.ga', telephone: '011 44 55 66' },
  },
  site_web: 'https://brasserie.ga',
  score: 74,
  brief: { resume: 'Brasserie, 300 salariés.', potentiel: 'Formation IA des fonctions support.', sources: [{ url: 'https://brasserie.ga' }] },
  contacts: [
    { nom: 'Awa Ndong', fonction: 'DRH', email: 'drh@brasserie.ga', whatsapp: '077 12 34 56', source_url: 'https://brasserie.ga/equipe', principal: true },
    { nom: 'Paul Mba', fonction: 'DG', linkedin_url: 'https://www.linkedin.com/in/paul', source_url: 'https://www.linkedin.com/in/paul' },
  ],
  messages: [
    { canal: 'email', objet: 'Diagnostic IA gratuit', contenu: `Bonjour Madame Ndong, voici le lien : ${REPERE_LIEN}\n\nJade, Studia Academy` },
    { canal: 'linkedin', contact: 1, contenu: 'Bonjour Paul, …' },
  ],
}

const LUNDI_10H = new Date('2027-01-04T09:00:00Z')

beforeEach(() => {
  for (const t of Object.keys(base)) delete base[t]
  envois.email = []
  envois.whatsapp = []
  envois.quota = true
  envois.emailOk = true
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(LUNDI_10H)
  process.env.AGENT_PROSPECTION_KEY = 'k'.repeat(40)
  process.env.PROSPECTION_EMAIL_FROM = 'Jade — Studia Academy <jade@studia.academy>'
  delete process.env.PROSPECTION_ENVOI_AUTO
})

describe('creerProspect', () => {
  it('crée entreprise, diagnostic prêt, contacts et suivi, puis envoie l’email avec le lien publié', async () => {
    const r = await creerProspect(admin, CREATION, { type: 'agent' })
    expect(r.ok).toBe(true)
    const entreprise = base.company_profiles[0]
    expect(entreprise).toMatchObject({ nom_entreprise: 'Brasserie du Nord', origine: 'prospection', prospection_score: 74, prospection_etape: 'contacte' })
    expect(base.company_diagnostics[0]).toMatchObject({ demandeur_id: null, statut: 'publie', origine_config: 'pack' })
    expect(base.prospect_contacts).toHaveLength(2)

    expect(envois.email).toHaveLength(1)
    const mail = envois.email[0]
    expect(mail.to).toBe('drh@brasserie.ga')
    expect(mail.from).toContain('jade@studia.academy')
    expect(String(mail.text)).toContain(`/d/${base.company_diagnostics[0].code}`)
    expect(String(mail.text)).not.toContain(REPERE_LIEN)
    expect(String(mail.text)).toContain('/desinscription?c=')
    expect((mail.headers as Record<string, string>)['List-Unsubscribe']).toContain('/api/prospection/desinscription?c=')

    const linkedin = base.prospection_actions.find((a) => a.canal === 'linkedin')
    expect(linkedin).toMatchObject({ statut: 'a_valider' })
    expect(envois.whatsapp).toHaveLength(0)
  })

  it('refuse un doublon et rend l’identifiant existant', async () => {
    const r1 = await creerProspect(admin, CREATION, { type: 'agent' })
    const r2 = await creerProspect(admin, { ...CREATION, fiche: { ...CREATION.fiche, nom: 'BRASSERIE DU NORD SA' } }, { type: 'agent' })
    expect(r2).toMatchObject({ ok: false, status: 409, id: r1.ok ? r1.id : '' })
    expect(base.company_profiles).toHaveLength(1)
  })

  it('refuse un contact sans source, sans rien écrire', async () => {
    const r = await creerProspect(admin, { ...CREATION, contacts: [{ nom: 'X', email: 'x@y.ga' }] }, { type: 'agent' })
    expect(r).toMatchObject({ ok: false, status: 400 })
    expect(base.company_profiles ?? []).toHaveLength(0)
  })

  it('envoi automatique coupé : les messages restent en attente', async () => {
    process.env.PROSPECTION_ENVOI_AUTO = '0'
    const r = await creerProspect(admin, CREATION, { type: 'agent' })
    expect(r.ok && r.envois.envoyes).toBe(0)
    expect(envois.email).toHaveLength(0)
    expect(base.company_diagnostics[0].statut).toBe('a_valider')
  })

  it('hors heures ouvrées : rien ne part', async () => {
    vi.setSystemTime(new Date('2027-01-09T10:00:00Z')) // samedi
    await creerProspect(admin, CREATION, { type: 'agent' })
    expect(envois.email).toHaveLength(0)
  })
})

describe('envoyerAction', () => {
  it('plafond atteint : le message reste en attente avec la raison', async () => {
    envois.quota = false
    await creerProspect(admin, CREATION, { type: 'agent' })
    const mail = base.prospection_actions.find((a) => a.canal === 'email')!
    expect(mail).toMatchObject({ statut: 'a_valider' })
    expect(String(mail.erreur)).toContain('Plafond')
    expect(envois.email).toHaveLength(0)
  })

  it('refus du fournisseur : échec, sans changer l’étape', async () => {
    envois.emailOk = false
    await creerProspect(admin, CREATION, { type: 'agent' })
    expect(base.prospection_actions.find((a) => a.canal === 'email')).toMatchObject({ statut: 'echec' })
    expect(base.company_profiles[0].prospection_etape).toBe('identifie')
  })

  it('pas deux messages au même contact en moins de 72 h, sauf geste de l’équipe', async () => {
    const r = await creerProspect(admin, CREATION, { type: 'agent' })
    if (!r.ok) throw new Error('création')
    await suivreProspect(admin, r.id, { messages: [{ canal: 'whatsapp', contenu: 'Relance' }] }, { type: 'agent' })
    const wa = base.prospection_actions.find((a) => a.canal === 'whatsapp')!
    expect(wa.statut).toBe('a_valider')
    expect(String(wa.erreur)).toContain('72 h')
    expect(await envoyerAction(admin, wa.id as string, { force: true })).toEqual({ ok: true })
    expect(envois.whatsapp[0][1]).toContain('STOP')
  })

  it('un contact désinscrit ne reçoit plus rien et ses messages sont annulés', async () => {
    process.env.PROSPECTION_ENVOI_AUTO = '0'
    await creerProspect(admin, CREATION, { type: 'agent' })
    const drh = base.prospect_contacts.find((c) => c.nom === 'Awa Ndong')!
    expect(await desinscrire(admin, drh.id as string)).toBe(true)
    expect(base.prospection_actions.find((a) => a.canal === 'email')).toMatchObject({ statut: 'annule' })
    delete process.env.PROSPECTION_ENVOI_AUTO
    expect((await envoyerEnAttente(admin)).envoyes).toBe(0)
    expect(envois.email).toHaveLength(0)
  })

  it('LinkedIn ne part jamais par le serveur', async () => {
    await creerProspect(admin, CREATION, { type: 'agent' })
    const li = base.prospection_actions.find((a) => a.canal === 'linkedin')!
    expect(await envoyerAction(admin, li.id as string, { force: true })).toEqual({ ok: false, error: 'Ce canal s’envoie à la main.' })
  })
})

describe('suivi et lecture', () => {
  it('trace l’étape et la note, et liste le prospect avec son diagnostic', async () => {
    const r = await creerProspect(admin, CREATION, { type: 'agent' })
    if (!r.ok) throw new Error('création')
    expect(await suivreProspect(admin, r.id, { etape: 'rdv', note: 'RDV jeudi 10 h' }, { type: 'equipe', id: 'admin-1' })).toMatchObject({ ok: true })
    expect(base.prospection_actions.filter((a) => a.canal === 'etape' || a.canal === 'note').map((a) => a.contenu)).toEqual(
      expect.arrayContaining(['Étape : rdv', 'RDV jeudi 10 h']),
    )
    const liste = await lireProspects(admin)
    expect(liste?.[0]).toMatchObject({ nom: 'Brasserie du Nord', etape: 'rdv', score: 74, diagnostic: { statut: 'publie', reponses: 0 } })
    expect(liste?.[0].contacts).toHaveLength(2)
  })

  it('refuse le suivi d’une entreprise qui ne vient pas de la prospection', async () => {
    base.company_profiles = [{ id: 'client-1', nom_entreprise: 'Client', origine: null }]
    expect(await suivreProspect(admin, 'client-1', { note: 'x' }, { type: 'agent' })).toMatchObject({ ok: false, status: 404 })
  })
})
