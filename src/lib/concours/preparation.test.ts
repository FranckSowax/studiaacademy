import { describe, expect, it } from 'vitest'
import { choisirFormationPrepa, dureeFormule, dureesPrepa, estFormule, fusionnerPrepa, type PrepaLiee } from './preparation'

const prepa = (p: Partial<PrepaLiee>): PrepaLiee => ({
  id: 'id',
  slug: 'prepa',
  titre: 'Prépa',
  sous_titre: null,
  description: null,
  objectifs: [],
  prerequis: [],
  intro_video_url: null,
  cover_image: null,
  prix_fcfa: 50_000,
  duree_estimee: null,
  niveau: null,
  live_code: null,
  formule_concours: 'standard',
  ...p,
})

const fiche = { intitule: 'TCF', prepa_titre: null, prepa_description: null, prepa_video_url: null }

describe('fusionnerPrepa', () => {
  it('renvoie null sans formation rattachée', () => {
    expect(fusionnerPrepa(fiche, [])).toBeNull()
  })

  it('reprend le contenu de la formation Standard quand la fiche est vide', () => {
    const f = fusionnerPrepa(fiche, [
      prepa({ id: 'c', formule_concours: 'commando', titre: 'Commando' }),
      prepa({ id: 's', titre: 'Prépa TCF', description: 'Tout le programme', intro_video_url: 'https://youtu.be/x', objectifs: ['Oral'] }),
    ])
    expect(f?.principale.id).toBe('s')
    expect(f?.titre).toBe('Prépa TCF')
    expect(f?.description).toBe('Tout le programme')
    expect(f?.videoUrl).toBe('https://youtu.be/x')
    expect(f?.objectifs).toEqual(['Oral'])
    expect(f?.formules.map((x) => x.formule)).toEqual(['standard', 'commando'])
  })

  it('prend la couverture de la Standard, sinon celle d’une autre formule', () => {
    const commando = prepa({ id: 'c', formule_concours: 'commando', cover_image: 'https://x/commando.jpg' })
    expect(fusionnerPrepa(fiche, [commando, prepa({ cover_image: 'https://x/standard.jpg' })])?.cover).toBe('https://x/standard.jpg')
    expect(fusionnerPrepa(fiche, [commando, prepa({ cover_image: ' ' })])?.cover).toBe('https://x/commando.jpg')
    expect(fusionnerPrepa(fiche, [prepa({})])?.cover).toBeNull()
  })

  it('garde les champs remplis sur la fiche concours', () => {
    const f = fusionnerPrepa(
      { ...fiche, prepa_titre: 'Titre fiche', prepa_description: 'Texte fiche', prepa_video_url: 'https://vimeo.com/1' },
      [prepa({ titre: 'Titre formation', description: 'Texte formation', intro_video_url: 'https://youtu.be/x' })],
    )
    expect(f?.titre).toBe('Titre fiche')
    expect(f?.description).toBe('Texte fiche')
    expect(f?.videoUrl).toBe('https://vimeo.com/1')
  })

  it('prend la première formule publiée faute de Standard', () => {
    const f = fusionnerPrepa(fiche, [prepa({ id: 'i', formule_concours: 'intensif' })])
    expect(f?.principale.id).toBe('i')
  })
})

describe('estFormule', () => {
  it('accepte les trois formules seulement', () => {
    expect(estFormule('commando')).toBe(true)
    expect(estFormule('derniere_ligne_droite')).toBe(false)
  })
})

describe('choisirFormationPrepa', () => {
  const standard = prepa({ id: 's', formule_concours: 'standard' })
  const intensif = prepa({ id: 'i', formule_concours: 'intensif' })

  it('ouvre la formation de la formule payée', () => {
    expect(choisirFormationPrepa([standard, intensif], 'intensif')?.id).toBe('i')
  })

  it('retombe sur la Standard quand la formule n’a pas de formation', () => {
    expect(choisirFormationPrepa([intensif, standard], 'commando')?.id).toBe('s')
  })

  it('prend la seule formation publiée faute de Standard, null sans formation', () => {
    expect(choisirFormationPrepa([intensif], 'commando')?.id).toBe('i')
    expect(choisirFormationPrepa([], 'standard')).toBeNull()
  })
})

describe('dureeFormule', () => {
  it('reprend la durée de la formation sans le nom de la formule', () => {
    expect(dureeFormule('standard', { duree_estimee: 'Standard : 12 semaines' })).toBe('12 semaines')
    expect(dureeFormule('intensif', { duree_estimee: '8 semaines' })).toBe('8 semaines')
  })

  it('donne la durée par défaut d’une formule sans formation', () => {
    expect(dureeFormule('commando')).toBe('4 semaines')
    expect(dureeFormule('intensif', { duree_estimee: null })).toBe('6 semaines')
  })

  it('lit les trois durées dans la formation Standard', () => {
    const standard = { duree_estimee: 'Standard : 5 semaines · Intensif : 3 semaines · Commando : 2 semaines' }
    expect(dureeFormule('standard', standard, standard)).toBe('5 semaines')
    expect(dureeFormule('intensif', undefined, standard)).toBe('3 semaines')
    expect(dureeFormule('commando', undefined, standard)).toBe('2 semaines')
  })

  it('préfère la durée de la formation propre à la formule', () => {
    const standard = { duree_estimee: 'Standard : 5 semaines ; Commando : 2 semaines' }
    expect(dureeFormule('commando', { duree_estimee: 'Commando : 10 jours' }, standard)).toBe('10 jours')
    expect(dureeFormule('intensif', undefined, standard)).toBe('6 semaines')
  })

  it('ne prête pas à une formule la durée de la Standard', () => {
    expect(dureeFormule('commando', undefined, { duree_estimee: '12 semaines' })).toBe('4 semaines')
    expect(dureeFormule('standard', { duree_estimee: 'Intensif : 3 semaines' })).toBe('12 semaines')
    expect(dureeFormule('standard', { duree_estimee: 'Standard :' })).toBe('12 semaines')
  })
})

describe('dureesPrepa', () => {
  const trois = 'Standard : 5 semaines · Intensif : 3 semaines · Commando : 2 semaines'

  it('lit les trois durées dans la Standard, ou dans la formation de chaque formule', () => {
    expect(dureesPrepa([prepa({ duree_estimee: trois })])).toEqual({ standard: 5, intensif: 3, commando: 2 })
    expect(
      dureesPrepa([
        prepa({ duree_estimee: '8 semaines' }),
        prepa({ formule_concours: 'intensif', duree_estimee: 'Intensif : 4 semaines' }),
        prepa({ formule_concours: 'commando', duree_estimee: '2 semaines' }),
      ]),
    ).toEqual({ standard: 8, intensif: 4, commando: 2 })
  })

  it('rend null si une durée manque, est illisible ou incohérente', () => {
    expect(dureesPrepa([])).toBeNull()
    expect(dureesPrepa([prepa({ duree_estimee: '12 semaines' })])).toBeNull()
    expect(dureesPrepa([prepa({ duree_estimee: 'Standard : 1 mois · Intensif : 3 semaines · Commando : 2 semaines' })])).toBeNull()
    expect(dureesPrepa([prepa({ duree_estimee: 'Standard : 3 semaines · Intensif : 5 semaines · Commando : 2 semaines' })])).toBeNull()
  })
})
