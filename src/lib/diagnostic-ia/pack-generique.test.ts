import { describe, expect, it } from 'vitest'
import { controlerCatalogue } from './catalogue'
import { packGenerique } from './pack-generique'
import { FAMILLES } from './referentiels'

describe('packGenerique', () => {
  it('passe les contrôles pour chaque famille de métier', () => {
    for (const f of FAMILLES) {
      const departements = [{ id: 'd1', label: f.label, famille: f.id, effectif: 5 }]
      expect(controlerCatalogue(packGenerique(departements), departements)).toEqual([])
    }
  })
  it('partage les tâches d’une famille entre ses départements', () => {
    const departements = [
      { id: 'a', label: 'Atelier A', famille: 'production' as const, effectif: 5 },
      { id: 'b', label: 'Atelier B', famille: 'production' as const, effectif: 5 },
      { id: 'c', label: 'Compta', famille: 'finance' as const, effectif: 2 },
    ]
    const pack = packGenerique(departements)
    expect(controlerCatalogue(pack, departements)).toEqual([])
    expect(pack.taches.find((t) => t.id === 'prod_rapport_poste')?.d).toEqual(['a', 'b'])
    expect(pack.taches.some((t) => t.id.startsWith('maint_'))).toBe(false)
  })
})
