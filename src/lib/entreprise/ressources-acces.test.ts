import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const acces = await import('./ressources-acces')

const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RESSOURCE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const PARTICIPANT = '11111111-1111-4111-8111-111111111111'
const AUTRE = '22222222-2222-4222-8222-222222222222'
const JETON = genererJeton()

const admin = () => fauxClientService() as unknown as Parameters<typeof acces.lireEspacePartage>[0]

beforeEach(() => {
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: LIVE }],
    live_sessions_suivi: [{ live_session_id: LIVE, code: 'NXUPU9' }],
    live_participations: [{ id: 'lp1', user_id: PARTICIPANT, session_code: 'NXUPU9' }],
    formation_espaces: [
      { id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_empreinte: empreinteJeton(JETON) },
    ],
    formation_ressources: [
      { id: RESSOURCE, espace_id: ESPACE, groupe: 'documents', titre: 'Stock', texte: null, demandes: [], fichier_chemin: `${ESPACE}/${RESSOURCE}.csv`, fichier_nom: 'stock.csv', ordre: 1 },
    ],
  })
})

describe('lireEspacePartage', () => {
  it('renvoie l’espace publié et ses ressources pour le bon jeton', async () => {
    const espace = await acces.lireEspacePartage(admin(), JETON)
    expect(espace).toMatchObject({ id: ESPACE, titre: 'Atelier IA' })
    expect(espace?.ressources.map((r) => r.id)).toEqual([RESSOURCE])
  })
  it('ne renvoie rien pour un jeton inconnu ou mal formé', async () => {
    expect(await acces.lireEspacePartage(admin(), genererJeton())).toBeNull()
    expect(await acces.lireEspacePartage(admin(), 'court')).toBeNull()
  })
  it('ne renvoie rien si l’espace est dépublié', async () => {
    base.tables.formation_espaces[0].publie = false
    expect(await acces.lireEspacePartage(admin(), JETON)).toBeNull()
  })
})

describe('lireEspaceDuCompte', () => {
  it('ouvre l’espace à un participant de la session', async () => {
    expect(await acces.lireEspaceDuCompte(admin(), ESPACE, PARTICIPANT)).toMatchObject({ id: ESPACE })
  })
  it('le refuse à un compte qui n’a pas suivi la session', async () => {
    expect(await acces.lireEspaceDuCompte(admin(), ESPACE, AUTRE)).toBeNull()
  })
})

describe('lireEspacesDuCompte', () => {
  it('donne l’espace publié de chaque session suivie, par code', async () => {
    expect(await acces.lireEspacesDuCompte(admin(), PARTICIPANT)).toEqual({ NXUPU9: ESPACE })
  })
})

describe('urlFichier', () => {
  it('signe l’URL d’un fichier de l’espace', async () => {
    expect(await acces.urlFichier(admin(), ESPACE, RESSOURCE)).toBe(`https://stockage.test/${ESPACE}/${RESSOURCE}.csv`)
  })
  it('refuse une ressource d’un autre espace', async () => {
    expect(await acces.urlFichier(admin(), '99999999-9999-4999-8999-999999999999', RESSOURCE)).toBeNull()
  })
})

describe('espaceDeLEntreprise', () => {
  it('ne renvoie l’espace que pour l’entreprise de sa session', async () => {
    expect(await acces.espaceDeLEntreprise(admin(), ENTREPRISE, ESPACE)).toMatchObject({ id: ESPACE })
    expect(await acces.espaceDeLEntreprise(admin(), AUTRE, ESPACE)).toBeNull()
  })
})
