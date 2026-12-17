import { describe, expect, it } from 'vitest'
import {
  cheminFichier, grouperRessources, lireDemandes, lireEspaceInput, lireRessourceInput, validerFichier, type Ressource,
} from './ressources-regles'

const ressource = (r: Partial<Ressource>): Ressource => ({
  id: 'r', espace_id: 'e', groupe: 'demandes', titre: 'T', texte: null, demandes: [], fichier_chemin: null, fichier_nom: null, ordre: 0, ...r,
})

describe('lireDemandes', () => {
  it('garde une demande par ligne non vide', () => {
    expect(lireDemandes(' Résume cet e-mail \n\n  Fais un tableau\r\n')).toEqual(['Résume cet e-mail', 'Fais un tableau'])
  })
  it('renvoie une liste vide pour autre chose qu’un texte', () => {
    expect(lireDemandes(null)).toEqual([])
  })
  it('plafonne à 30 demandes', () => {
    expect(lireDemandes(Array.from({ length: 40 }, (_, i) => `d${i}`).join('\n'))).toHaveLength(30)
  })
})

describe('lireEspaceInput', () => {
  it('accepte un titre et une introduction', () => {
    expect(lireEspaceInput({ titre: ' Atelier IA ', introduction: '' })).toEqual({ ok: true, valeurs: { titre: 'Atelier IA', introduction: null } })
  })
  it('refuse un titre trop court', () => {
    expect(lireEspaceInput({ titre: 'A' }).ok).toBe(false)
  })
})

describe('lireRessourceInput', () => {
  it('lit une ressource avec ses demandes', () => {
    expect(lireRessourceInput({ groupe: 'exercices', titre: 'Cas 1', texte: 'Consigne', demandes: 'a\nb' })).toEqual({
      ok: true, valeurs: { groupe: 'exercices', titre: 'Cas 1', texte: 'Consigne', demandes: ['a', 'b'] },
    })
  })
  it('refuse une rubrique inconnue', () => {
    expect(lireRessourceInput({ groupe: 'bonus', titre: 'Cas 1' }).ok).toBe(false)
  })
  it('refuse un titre vide', () => {
    expect(lireRessourceInput({ groupe: 'fiche', titre: ' ' }).ok).toBe(false)
  })
})

describe('validerFichier', () => {
  it('accepte un pdf de moins de 10 Mo', () => {
    expect(validerFichier({ name: 'Fiche Copilot.PDF', size: 1000 })).toEqual({ ok: true, extension: 'pdf' })
  })
  it('refuse un type non prévu', () => {
    expect(validerFichier({ name: 'macro.exe', size: 10 }).ok).toBe(false)
  })
  it('refuse un fichier vide ou de plus de 10 Mo', () => {
    expect(validerFichier({ name: 'a.pdf', size: 0 }).ok).toBe(false)
    expect(validerFichier({ name: 'a.pdf', size: 10 * 1024 * 1024 + 1 }).ok).toBe(false)
  })
})

describe('cheminFichier', () => {
  it('range le fichier sous son espace, nommé par la ressource', () => {
    expect(cheminFichier('esp', 'res', 'csv')).toBe('esp/res.csv')
  })
})

describe('grouperRessources', () => {
  it('suit l’ordre des rubriques puis l’ordre saisi, sans rubrique vide', () => {
    const groupes = grouperRessources([
      ressource({ id: 'b', groupe: 'documents', ordre: 2 }),
      ressource({ id: 'a', groupe: 'documents', ordre: 1 }),
      ressource({ id: 'f', groupe: 'fiche' }),
    ])
    expect(groupes.map((g) => g.groupe)).toEqual(['fiche', 'documents'])
    expect(groupes[1].ressources.map((r) => r.id)).toEqual(['a', 'b'])
  })
  it('départage deux ressources de même ordre par leur identifiant', () => {
    const groupes = grouperRessources([ressource({ id: 'c', ordre: 1 }), ressource({ id: 'a', ordre: 1 }), ressource({ id: 'b', ordre: 0 })])
    expect(groupes[0].ressources.map((r) => r.id)).toEqual(['b', 'a', 'c'])
  })
})
