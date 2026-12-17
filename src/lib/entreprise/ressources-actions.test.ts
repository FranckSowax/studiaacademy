import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ADMIN = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const AUTRE_ENTREPRISE = '4a1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6072'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const R1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
const R2 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'

const etat = { user: null as { id: string } | null, role: null as string | null }

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: etat.user } }) },
    rpc: async () => ({ data: etat.role, error: null }),
  }),
}))
vi.mock('next/navigation', () => ({
  redirect: (vers: string) => {
    throw new Error(`REDIRECTION:${vers}`)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const actions = await import('./ressources-actions')

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: false, partage_empreinte: null }],
    formation_ressources: [
      { id: R1, espace_id: ESPACE, groupe: 'documents', titre: 'A', texte: null, demandes: [], fichier_chemin: `${ESPACE}/${R1}.csv`, fichier_nom: 'a.csv', ordre: 1 },
      { id: R2, espace_id: ESPACE, groupe: 'documents', titre: 'B', texte: null, demandes: [], fichier_chemin: null, fichier_nom: null, ordre: 2 },
    ],
  })
  etat.user = { id: ADMIN }
  etat.role = 'admin'
})
afterEach(() => vi.restoreAllMocks())

describe('refus par rôle', () => {
  const ENTREES: [string, () => Promise<unknown>][] = [
    ['creerEspace', () => actions.creerEspace(ENTREPRISE, LIEN, { titre: 'Atelier' })],
    ['modifierEspace', () => actions.modifierEspace(ENTREPRISE, ESPACE, { titre: 'Atelier' })],
    ['publierEspace', () => actions.publierEspace(ENTREPRISE, ESPACE, true)],
    ['supprimerRessource', () => actions.supprimerRessource(ENTREPRISE, ESPACE, R1)],
    ['deplacerRessource', () => actions.deplacerRessource(ENTREPRISE, ESPACE, R2, 'haut')],
    ['genererLienPartage', () => actions.genererLienPartage(ENTREPRISE, ESPACE)],
    ['revoquerLienPartage', () => actions.revoquerLienPartage(ENTREPRISE, ESPACE)],
    [
      'la page d’aperçu admin',
      async () => (await import('@/app/(admin)/admin/entreprise/[id]/ressources/[espaceId]/page')).default({ params: Promise.resolve({ id: ENTREPRISE, espaceId: ESPACE }) }),
    ],
    [
      'le téléchargement de l’aperçu admin',
      async () =>
        (await import('@/app/(admin)/admin/entreprise/[id]/ressources/[espaceId]/fichier/[fichierId]/route')).GET(new Request('https://localhost/x'), {
          params: Promise.resolve({ id: ENTREPRISE, espaceId: ESPACE, fichierId: R1 }),
        }),
    ],
  ]
  it.each(ENTREES)('%s est refusé à un compte sans rôle d’équipe, avant toute lecture', async (_nom, appeler) => {
    etat.role = null
    await expect(appeler()).rejects.toThrow('REDIRECTION:/dashboard')
    expect(base.clients).toBe(0)
  })
})

describe('espace', () => {
  it('crée l’espace d’une session de l’entreprise, non publié', async () => {
    base.tables.formation_espaces = []
    const r = await actions.creerEspace(ENTREPRISE, LIEN, { titre: ' Atelier IA ' })
    expect(r.ok).toBe(true)
    expect(base.tables.formation_espaces[0]).toMatchObject({ company_session_id: LIEN, titre: 'Atelier IA', introduction: null })
  })
  it('refuse la session d’une autre entreprise', async () => {
    base.tables.formation_espaces = []
    expect((await actions.creerEspace(AUTRE_ENTREPRISE, LIEN, { titre: 'Atelier IA' })).ok).toBe(false)
    expect(base.tables.formation_espaces).toEqual([])
  })
  it('refuse d’agir sur l’espace d’une autre entreprise', async () => {
    expect((await actions.publierEspace(AUTRE_ENTREPRISE, ESPACE, true)).ok).toBe(false)
    expect(base.tables.formation_espaces[0].publie).toBe(false)
  })
  it('publie puis dépublie', async () => {
    expect((await actions.publierEspace(ENTREPRISE, ESPACE, true)).ok).toBe(true)
    expect(base.tables.formation_espaces[0].publie).toBe(true)
    await actions.publierEspace(ENTREPRISE, ESPACE, false)
    expect(base.tables.formation_espaces[0].publie).toBe(false)
  })
})

describe('lien de partage', () => {
  it('ne conserve que l’empreinte du jeton renvoyé', async () => {
    const r = await actions.genererLienPartage(ENTREPRISE, ESPACE)
    if (!r.ok) throw new Error('génération refusée')
    expect(r.jeton).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(base.tables.formation_espaces[0].partage_empreinte).toBe(empreinteJeton(r.jeton))
    expect(JSON.stringify(base.tables)).not.toContain(r.jeton)
  })
  it('la révocation efface l’empreinte', async () => {
    await actions.genererLienPartage(ENTREPRISE, ESPACE)
    await actions.revoquerLienPartage(ENTREPRISE, ESPACE)
    expect(base.tables.formation_espaces[0].partage_empreinte).toBeNull()
  })
})

describe('ressources', () => {
  it('supprime la ressource et son fichier', async () => {
    expect((await actions.supprimerRessource(ENTREPRISE, ESPACE, R1)).ok).toBe(true)
    expect(base.tables.formation_ressources.map((r) => r.id)).toEqual([R2])
    expect(base.supprimes).toEqual([`${ESPACE}/${R1}.csv`])
  })
  it('monte une ressource en échangeant son ordre avec la précédente', async () => {
    expect((await actions.deplacerRessource(ENTREPRISE, ESPACE, R2, 'haut')).ok).toBe(true)
    const ordre = Object.fromEntries(base.tables.formation_ressources.map((r) => [r.id, r.ordre]))
    expect(ordre).toEqual({ [R1]: 2, [R2]: 1 })
  })
  it('journalise un fichier qui n’a pas pu être retiré, sans bloquer la suppression', async () => {
    base.erreurs.storage = { remove: { code: 'panne' } }
    expect((await actions.supprimerRessource(ENTREPRISE, ESPACE, R1)).ok).toBe(true)
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(R1)
  })
  it('ne fait rien pour la première ressource que l’on monte', async () => {
    expect((await actions.deplacerRessource(ENTREPRISE, ESPACE, R1, 'haut')).ok).toBe(true)
    expect(base.tables.formation_ressources.find((r) => r.id === R1)?.ordre).toBe(1)
  })
})

describe('détachement de la session', () => {
  it('supprime les fichiers de l’espace en détachant', async () => {
    const dossier = await import('./dossier-actions')
    base.tables.live_sessions_suivi = []
    base.tables.company_members = []
    const r = await dossier.detacherSession(ENTREPRISE, LIEN)
    expect(r.ok).toBe(true)
    expect(base.supprimes).toEqual([`${ESPACE}/${R1}.csv`])
    expect(base.tables.company_sessions).toEqual([])
  })
  it('garde les fichiers si le détachement échoue', async () => {
    const dossier = await import('./dossier-actions')
    base.erreurs.company_sessions = { delete: { code: 'XX000' } }
    const r = await dossier.detacherSession(ENTREPRISE, LIEN)
    expect(r.ok).toBe(false)
    expect(base.supprimes).toEqual([])
    expect(base.tables.company_sessions).toHaveLength(1)
  })
})

describe('aperçu admin', () => {
  const telecharger = async (entreprise: string, ressource: string) =>
    (await import('@/app/(admin)/admin/entreprise/[id]/ressources/[espaceId]/fichier/[fichierId]/route')).GET(new Request('https://localhost/x'), {
      params: Promise.resolve({ id: entreprise, espaceId: ESPACE, fichierId: ressource }),
    })

  it('télécharge un fichier d’un espace non publié', async () => {
    const reponse = await telecharger(ENTREPRISE, R1)
    expect(reponse.status).toBe(307)
    expect(reponse.headers.get('location')).toBe(`https://stockage.test/${ESPACE}/${R1}.csv?token=t&download=a.csv`)
    expect(reponse.headers.get('cache-control')).toBe('no-store')
  })
  it('ne sert pas le fichier par une autre entreprise, ni une ressource sans fichier', async () => {
    expect((await telecharger(AUTRE_ENTREPRISE, R1)).status).toBe(404)
    expect((await telecharger(ENTREPRISE, R2)).status).toBe(404)
  })
})
