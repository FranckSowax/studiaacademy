import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const acces = await import('./relance-acces')

const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RELANCE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const JOUR = 86_400_000
const T0 = Date.parse('2026-12-17T10:00:00Z')
const JETON = genererJeton()
const espace = { id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_actif: false }
const admin = () => fauxClientService() as unknown as Parameters<typeof acces.lireContexteEnvoi>[0]

beforeEach(() => {
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: 'ent', live_session_id: LIVE }],
    live_sessions_suivi: [
      {
        live_session_id: LIVE, titre: 'Atelier IA', date_formation: '2026-11-20',
        donnees: {
          participants: [
            { id: 'p1', prenom: 'Awa', email: 'awa@x.ga', academy_user_id: null },
            { id: 'p2', prenom: 'Awa', email: 'AWA@x.ga', academy_user_id: null },
            { id: 'p3', prenom: 'Bob', email: null, academy_user_id: null },
            { id: 'p4', prenom: 'Cléa', email: 'clea@x.ga', academy_user_id: null },
            { id: 'p5', prenom: 'Scott', email: 'scott@studia.ga', academy_user_id: null },
          ],
        },
      },
    ],
    profiles: [{ id: 'u', email: 'scott@studia.ga', role: 'admin' }],
    collaborators: [],
    formation_desinscriptions: [{ email: 'clea@x.ga' }],
    formation_espaces: [{ ...espace, partage_empreinte: null }],
    formation_ressources: [],
    formation_relances: [{ id: RELANCE, espace_id: ESPACE, objet: 'Vos ressources', created_at: new Date(T0 - 10 * JOUR).toISOString() }],
    formation_relance_destinataires: [
      { id: 'd1', relance_id: RELANCE, participant_cle: 'awa@x.ga', prenom: 'Awa', email: 'awa@x.ga', jeton_empreinte: empreinteJeton(JETON), envoye: true, reponse: null, created_at: new Date(T0 - 10 * JOUR).toISOString() },
    ],
  })
})

describe('lireContexteEnvoi', () => {
  it('dédoublonne, puis écarte sans e-mail, désinscrits et équipe', async () => {
    const c = await acces.lireContexteEnvoi(admin(), espace)
    expect(c.decompte.destinataires.map((d) => d.email)).toEqual(['awa@x.ga'])
    expect(c.decompte).toMatchObject({ sans_email: 1, desinscrits: 1, equipe: 1, deja_repondu: 0 })
    expect(c.datesEnvois).toHaveLength(1)
  })
  it('échoue au lieu de prendre une erreur de lecture pour une liste vide', async () => {
    base.erreurs.formation_desinscriptions = { select: { code: 'XX000' } }
    await expect(acces.lireContexteEnvoi(admin(), espace)).rejects.toThrow()
  })
  it('n’écrit plus à quelqu’un qui a déjà répondu', async () => {
    base.tables.formation_relance_destinataires[0].reponse = 'fait'
    const c = await acces.lireContexteEnvoi(admin(), espace)
    expect(c.decompte.destinataires).toEqual([])
    expect(c.decompte.deja_repondu).toBe(1)
  })
})

describe('lireSuiviRelances', () => {
  it('lit chaque espace et signale un blocage lisible si une lecture échoue', async () => {
    const ok = await acces.lireSuiviRelances(admin(), [espace], T0)
    expect(ok[ESPACE]).toMatchObject({ a_envoyer: 1, envois: [{ id: RELANCE }] })
    base.erreurs.formation_relance_destinataires = { select: { code: 'XX000' } }
    const ko = await acces.lireSuiviRelances(admin(), [espace], T0)
    expect(ko[ESPACE]).toMatchObject({ a_envoyer: 0, blocage: 'Lecture impossible, aucun e-mail envoyé. Réessayez dans un instant.' })
  })
})

describe('lireDestinataireParJeton', () => {
  it('ouvre l’espace au destinataire, sans rien écrire', async () => {
    const avant = JSON.stringify(base.tables)
    const r = await acces.lireDestinataireParJeton(admin(), JETON, T0)
    expect(r).toMatchObject({ espace: { id: ESPACE }, destinataire: { id: 'd1', prenom: 'Awa', reponse: null, desinscrit: false } })
    expect(JSON.stringify(base.tables)).toBe(avant)
  })
  it('refuse un lien de plus de 60 jours', async () => {
    expect(await acces.lireDestinataireParJeton(admin(), JETON, T0 + 51 * JOUR)).toBeNull()
  })
  it('refuse si l’espace est dépublié, ou si le jeton est inconnu', async () => {
    expect(await acces.lireDestinataireParJeton(admin(), genererJeton(), T0)).toBeNull()
    base.tables.formation_espaces[0].publie = false
    expect(await acces.lireDestinataireParJeton(admin(), JETON, T0)).toBeNull()
  })
})

describe('lireDestinatairePourDesinscription', () => {
  it('reste possible avec un lien de plus de 60 jours ou un espace dépublié', async () => {
    base.tables.formation_espaces[0].publie = false
    base.tables.formation_relances[0].created_at = new Date(T0 - 200 * JOUR).toISOString()
    expect(await acces.lireDestinatairePourDesinscription(admin(), JETON)).toEqual({ id: 'd1', email: 'awa@x.ga', desinscrit: false })
  })
  it('refuse un jeton inconnu', async () => {
    expect(await acces.lireDestinatairePourDesinscription(admin(), genererJeton())).toBeNull()
    expect(await acces.lireDestinatairePourDesinscription(admin(), 'n’importe quoi')).toBeNull()
  })
})

describe('purgerReponsesAnciennes', () => {
  it('efface les lignes de plus de 12 mois', async () => {
    base.tables.formation_relance_destinataires.push({ id: 'vieux', relance_id: RELANCE, email: 'z@x.ga', created_at: new Date(T0 - 400 * JOUR).toISOString() })
    expect(await acces.purgerReponsesAnciennes(admin(), T0)).toBe(1)
    expect(base.tables.formation_relance_destinataires.map((d) => d.id)).toEqual(['d1'])
  })
  it('lève une erreur si la suppression échoue, pour que la tâche nocturne la journalise', async () => {
    base.erreurs.formation_relance_destinataires = { delete: { code: 'XX000' } }
    await expect(acces.purgerReponsesAnciennes(admin(), T0)).rejects.toThrow()
  })
})
