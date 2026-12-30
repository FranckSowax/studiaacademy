import { describe, expect, it } from 'vitest'
import {
  avecAteliersMetier,
  estFormationMetier,
  estSecteurValide,
  horsCollectionMetier,
  indexerParSecteur,
  type LigneFormationSecteur,
} from './secteur-link'

const ligne = (p: Partial<LigneFormationSecteur>): LigneFormationSecteur => ({
  slug: 'formation-x',
  titre: 'Formation X',
  prix_fcfa: 0,
  live_code: null,
  secteur_slug: null,
  ...p,
})

describe('estSecteurValide', () => {
  it('accepte un slug de secteur connu et refuse le reste', () => {
    expect(estSecteurValide('secretariat')).toBe(true)
    expect(estSecteurValide('dirigeant')).toBe(false)
    expect(estSecteurValide('')).toBe(false)
  })
})

describe('horsCollectionMetier', () => {
  const liste = [{ slug: 'pc-express' }, { slug: 'assistant-ab12' }, { slug: 'sbam' }]

  it('retire des listes les formations rattachées à un secteur', () => {
    const collection = indexerParSecteur([ligne({ slug: 'assistant-ab12', secteur_slug: 'secretariat' })])
    expect(horsCollectionMetier(liste, collection).map((f) => f.slug)).toEqual(['pc-express', 'sbam'])
  })

  it('laisse la liste intacte quand la collection est vide', () => {
    expect(horsCollectionMetier(liste, new Map())).toBe(liste)
  })
})

describe('avecAteliersMetier', () => {
  it('range les formations métier en ateliers, après les autres, avec leur secteur', () => {
    const f = (slug: string, categorie: string | null = null) => ({ slug, titre: slug, categorie, type_formation: 'formation_courte' })
    const collection = indexerParSecteur([ligne({ slug: 'rh', secteur_slug: 'ressources-humaines' }), ligne({ slug: 'sec', secteur_slug: 'secretariat' })])
    expect(avecAteliersMetier([f('rh'), f('sbam', 'Accueil'), f('sec', 'Bureau')], collection)).toEqual([
      f('sbam', 'Accueil'),
      { ...f('rh', 'Ressources Humaines'), type_formation: 'atelier_masterclass' },
      { ...f('sec', 'Bureau'), type_formation: 'atelier_masterclass' },
    ])
  })
})

describe('indexerParSecteur', () => {
  it('ne laisse jamais une préparation concours prendre la place de l’atelier du secteur', () => {
    const atelier = ligne({ slug: 'excel', titre: 'Excel, factures et relances sans y passer ses soirées' })
    for (const prepa of [{ concours_id: 'c1' }, { type_formation: 'preparation_concours' }]) {
      const dscg = ligne({ slug: 'dscg', titre: 'Prépa DSCG', secteur_slug: 'comptabilite-finance', ...prepa })
      expect(indexerParSecteur([dscg, atelier]).get('comptabilite-finance')?.slug).toBe('excel')
      expect(estFormationMetier(dscg)).toBe(false)
    }
  })

  it('range chaque formation sous son secteur, avec son code Studia Live', () => {
    const index = indexerParSecteur([
      ligne({ slug: 'assistant-ab12', titre: 'Assistant augmenté', secteur_slug: 'secretariat', live_code: 'ASSIST1' }),
      ligne({ slug: 'rh-cd34', secteur_slug: 'ressources-humaines', prix_fcfa: 25000 }),
    ])
    expect(index.size).toBe(2)
    expect(index.get('secretariat')).toEqual({
      slug: 'assistant-ab12',
      titre: 'Assistant augmenté',
      prix_fcfa: 0,
      live_code: 'ASSIST1',
    })
    expect(index.get('ressources-humaines')?.prix_fcfa).toBe(25000)
  })

  it('ignore les formations sans secteur ou au secteur inconnu', () => {
    const index = indexerParSecteur([ligne({}), ligne({ secteur_slug: 'inconnu' })])
    expect(index.size).toBe(0)
  })

  it('reconnaît une formation non rattachée à son titre, malgré la casse et la ponctuation', () => {
    const index = indexerParSecteur([
      ligne({ slug: 'courriers-a0oa', titre: 'Courriers, notes et dossiers en deux fois moins de temps' }),
      ligne({ slug: 'assistant-2ew0', titre: "L’ASSISTANT(E) AUGMENTÉ(E) : e-mails, comptes rendus, agenda " }),
      ligne({ slug: 'pc-express', titre: 'Clavier Express' }),
    ])
    expect(index.get('administration')?.slug).toBe('courriers-a0oa')
    expect(index.get('secretariat')?.slug).toBe('assistant-2ew0')
    expect(index.size).toBe(2)
  })

  it('fait passer le rattachement de l’admin avant la reconnaissance par titre', () => {
    const index = indexerParSecteur([
      ligne({ slug: 'par-titre', titre: 'Moins de paperasse, plus de temps pour les patients' }),
      ligne({ slug: 'choisie', titre: 'Autre titre', secteur_slug: 'sante' }),
    ])
    expect(index.get('sante')?.slug).toBe('choisie')
  })

  it('garde la première formation quand deux visent le même secteur', () => {
    const index = indexerParSecteur([
      ligne({ slug: 'recente', secteur_slug: 'sante' }),
      ligne({ slug: 'ancienne', secteur_slug: 'sante' }),
    ])
    expect(index.get('sante')?.slug).toBe('recente')
  })
})
