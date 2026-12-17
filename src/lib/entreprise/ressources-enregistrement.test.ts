import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const { enregistrerRessource } = await import('./ressources-enregistrement')

const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const admin = () => fauxClientService() as unknown as Parameters<typeof enregistrerRessource>[0]
const fichier = (nom: string, contenu = 'a;b') => new File([contenu], nom, { type: 'text/csv' })

beforeEach(() => {
  reinitialiser({
    formation_ressources: [{ id: 'r0', espace_id: ESPACE, groupe: 'documents', titre: 'Ancien', demandes: [], ordre: 4 }],
  })
})

afterEach(() => vi.restoreAllMocks())

describe('enregistrerRessource', () => {
  it('range la ressource à la fin de sa rubrique et envoie le fichier sous un nom neutre', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'documents', titre: 'Stock' }, fichier('État du stock.csv'))
    if (!r.ok) throw new Error(r.error)
    const creee = base.tables.formation_ressources.find((l) => l.id === r.id)
    expect(creee).toMatchObject({ titre: 'Stock', ordre: 5, fichier_nom: 'État du stock.csv', fichier_chemin: `${ESPACE}/${r.id}.csv` })
    expect(base.fichiers).toEqual([`${ESPACE}/${r.id}.csv`])
  })
  it('retire le fichier et la ligne si le chemin ne peut pas être enregistré', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    base.erreurs.formation_ressources = { update: { code: 'XX000' } }
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'documents', titre: 'Stock' }, fichier('stock.csv'))
    expect(r).toEqual({ ok: false, error: 'Le fichier n’a pas pu être enregistré. Réessayez.' })
    expect(base.tables.formation_ressources.map((l) => l.id)).toEqual(['r0'])
    expect(base.supprimes).toEqual(base.fichiers)
    expect(base.fichiers).toHaveLength(1)
  })
  it('refuse un fichier d’un type non prévu sans rien créer', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'documents', titre: 'Macro' }, fichier('macro.exe'))
    expect(r.ok).toBe(false)
    expect(base.tables.formation_ressources).toHaveLength(1)
    expect(base.fichiers).toEqual([])
  })
  it('refuse une ressource sans texte, sans demande et sans fichier', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'exercices', titre: 'Vide' }, null)
    expect(r).toEqual({ ok: false, error: 'Ajoutez un texte, des demandes ou un fichier.' })
  })
  it('accepte des demandes seules', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'demandes', titre: 'Les 10', demandes: 'a\nb' }, null)
    expect(r.ok).toBe(true)
    expect(base.tables.formation_ressources.at(-1)).toMatchObject({ demandes: ['a', 'b'], ordre: 1 })
  })
})
