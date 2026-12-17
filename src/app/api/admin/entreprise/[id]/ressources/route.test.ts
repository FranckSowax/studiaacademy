import { beforeEach, describe, expect, it, vi } from 'vitest'
import { base, fauxClientService, reinitialiser } from '@/lib/entreprise/test-faux-client'

/** Envoi d'une ressource par l'admin : un fichier facultatif par requête, erreurs toujours en JSON. */

const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const ADRESSE = `https://localhost:8080/api/admin/entreprise/${ENTREPRISE}/ressources`

const requireAdmin = vi.fn(async () => ({ userId: 'u', role: 'admin' }))
vi.mock('@/lib/auth/require-admin', () => ({ requireAdmin }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const { POST } = await import('./route')

const params = { params: Promise.resolve({ id: ENTREPRISE }) }
function formulaire(champs: Record<string, string | File>) {
  const f = new FormData()
  f.set('espace_id', ESPACE)
  for (const [nom, valeur] of Object.entries(champs)) f.set(nom, valeur)
  return f
}
const requete = (body: BodyInit, headers: Record<string, string> = {}) => new Request(ADRESSE, { method: 'POST', body, headers })
const csv = (nom: string) => new File(['a;b'], nom, { type: 'text/csv' })

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SITE_URL
  requireAdmin.mockClear()
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE }],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', publie: false }],
    formation_ressources: [],
  })
})

describe('POST /api/admin/entreprise/[id]/ressources', () => {
  it('vérifie le rôle admin avant toute lecture', async () => {
    requireAdmin.mockRejectedValueOnce(new Error('REDIRECTION:/dashboard'))
    await expect(POST(requete(formulaire({ groupe: 'documents', fichier: csv('a.csv') })), params)).rejects.toThrow('REDIRECTION')
    expect(base.clients).toBe(0)
  })
  it('ajoute une ressource avec son fichier, titrée par le nom du fichier si le titre est vide', async () => {
    const reponse = await POST(requete(formulaire({ groupe: 'documents', titre: ' ', fichier: csv('etat_du-stock.csv') })), params)
    expect(reponse.status).toBe(200)
    expect(await reponse.json()).toEqual({ ok: true })
    expect(base.tables.formation_ressources).toHaveLength(1)
    expect(base.tables.formation_ressources[0]).toMatchObject({ titre: 'etat du stock', groupe: 'documents', fichier_nom: 'etat_du-stock.csv' })
    expect(base.fichiers).toHaveLength(1)
  })
  it('garde le titre saisi', async () => {
    await POST(requete(formulaire({ groupe: 'documents', titre: 'Stock', fichier: csv('a.csv') })), params)
    expect(base.tables.formation_ressources[0].titre).toBe('Stock')
  })
  it('ajoute une ressource sans fichier, avec texte et demandes', async () => {
    const reponse = await POST(requete(formulaire({ groupe: 'demandes', titre: 'Les 10', texte: 'Note', demandes: 'a\nb' })), params)
    expect(await reponse.json()).toEqual({ ok: true })
    expect(base.tables.formation_ressources[0]).toMatchObject({ titre: 'Les 10', texte: 'Note', demandes: ['a', 'b'] })
  })
  it('exige un titre quand il n’y a pas de fichier', async () => {
    const reponse = await POST(requete(formulaire({ groupe: 'demandes', demandes: 'a' })), params)
    expect(reponse.status).toBe(400)
    expect(await reponse.json()).toEqual({ ok: false, error: 'Donnez un titre à la ressource.' })
  })
  it('refuse l’espace d’une autre entreprise', async () => {
    base.tables.company_sessions[0].company_id = '4a1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6072'
    const reponse = await POST(requete(formulaire({ groupe: 'documents', fichier: csv('a.csv') })), params)
    expect(reponse.status).toBe(404)
    expect(base.tables.formation_ressources).toEqual([])
  })
  it('répond 413 en JSON quand le corps est tronqué ou illisible', async () => {
    const tronque = requete('--x\r\nContent-Disposition: form-data; name="fichier"; filename="a.csv"\r\n\r\na;b', {
      'content-type': 'multipart/form-data; boundary=x',
    })
    const reponse = await POST(tronque, params)
    expect(reponse.status).toBe(413)
    expect(await reponse.json()).toEqual({ ok: false, error: 'Envoi trop lourd ou interrompu. 10 Mo au plus par fichier.' })
  })
  it('répond 403 en JSON à une origine illisible, sans lever d’exception', async () => {
    const reponse = await POST(requete(formulaire({ groupe: 'documents', fichier: csv('a.csv') }), { origin: 'null' }), params)
    expect(reponse.status).toBe(403)
    expect(await reponse.json()).toEqual({ ok: false, error: 'Origine refusée.' })
    expect(base.clients).toBe(0)
  })
  it('refuse un autre site, accepte l’hôte public derrière le proxy', async () => {
    const autre = await POST(requete(formulaire({ groupe: 'documents', fichier: csv('a.csv') }), { origin: 'https://pirate.example' }), params)
    expect(autre.status).toBe(403)
    const publique = await POST(
      requete(formulaire({ groupe: 'documents', fichier: csv('a.csv') }), { origin: 'https://www.studia.academy', 'x-forwarded-host': 'www.studia.academy' }),
      params,
    )
    expect(publique.status).toBe(200)
  })
})
