import { describe, expect, it } from 'vitest'
import { anonymiser, masquerNom } from './leaderboard-regles'

describe('masquerNom', () => {
  it('ne garde que l’initiale du prénom, suivie de trois étoiles', () => {
    expect(masquerNom('Franck Migan')).toBe('F***')
    expect(masquerNom('  élodie')).toBe('É***')
    expect(masquerNom('jo')).toBe('J***')
    expect(masquerNom('42-marie')).toBe('M***')
  })

  it('sans nom exploitable, reste neutre', () => {
    for (const vide of ['', '   ', '123', null, undefined]) expect(masquerNom(vide)).toBe('É***')
  })
})

describe('anonymiser', () => {
  const lignes = [
    { user_id: 'u-1', nom: 'Awa Ndong', avatar_url: 'a.jpg', rank: 1, is_current: false, points: 900 },
    { user_id: 'u-2', nom: 'Franck Migan', avatar_url: 'f.jpg', rank: 2, is_current: true, points: 700 },
    { user_id: 'u-3', nom: 'Kevin', avatar_url: null, rank: 3, is_current: false, points: 100 },
  ]
  const vues = anonymiser(lignes)

  it('masque les autres : ni nom, ni photo, ni identifiant de compte', () => {
    expect(vues[0]).toEqual({ user_id: 'apprenant-1', nom: 'A***', avatar_url: null, rank: 1, is_current: false, points: 900 })
    expect(vues[2]).toMatchObject({ user_id: 'apprenant-3', nom: 'K***' })
    expect(JSON.stringify(vues)).not.toMatch(/Awa|Ndong|Kevin|u-1|u-3|a\.jpg/)
  })

  it('laisse l’élève connecté tel quel', () => {
    expect(vues[1]).toEqual(lignes[1])
  })
})
