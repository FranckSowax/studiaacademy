import { describe, expect, it } from 'vitest'
import { estHoteTechnique } from './hosts'

describe('estHoteTechnique', () => {
  it('reconnaît le domaine Railway, avec ou sans port et quelle que soit la casse', () => {
    expect(estHoteTechnique('studiaacademy-production.up.railway.app')).toBe(true)
    expect(estHoteTechnique('StudiaAcademy-Production.up.railway.app:443')).toBe(true)
  })

  it("laisse passer l'adresse publique et le développement local", () => {
    expect(estHoteTechnique('www.studia.academy')).toBe(false)
    expect(estHoteTechnique('studia.academy')).toBe(false)
    expect(estHoteTechnique('localhost:3000')).toBe(false)
  })

  it("ne se laisse pas tromper par un domaine qui contient seulement le suffixe", () => {
    expect(estHoteTechnique('up.railway.app.exemple.com')).toBe(false)
  })

  it('traite un hôte absent comme public', () => {
    expect(estHoteTechnique(null)).toBe(false)
    expect(estHoteTechnique('')).toBe(false)
  })
})
