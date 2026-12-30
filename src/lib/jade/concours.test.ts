import { describe, expect, it } from 'vitest'
import type { Concours } from '@/lib/concours/regles'
import { ficheDuBouton, fichesCitees, problemeAvecFiches, reponseAlerte } from './concours'

const f = (slug: string, intitule: string, organisme = 'Organisme', plus: Partial<Concours> = {}) =>
  ({ slug, intitule, organisme, famille: 'concours_emploi', statut: 'prevu', date_ouverture: null, date_limite: null, date_epreuve: null, fiabilite: 'officiel', priorite: 'P1', ...plus }) as Concours
const FICHES = [
  f('concours-beac-aes', 'Concours BEAC – AES', 'Banque centrale'),
  f('beac-recrutements-directs', 'BEAC – recrutements directs', 'Banque centrale'),
  f('concours-ena-gabon', "Concours d'entrée ENA Gabon"),
  f('concours-iai', 'Concours IAI Gabon'),
  f('concours-eamac', 'Concours EAMAC'),
]
const URL_BEAC = 'https://www.studia.academy/concours/concours-beac-aes'

describe('Jade — pages concours', () => {
  it('retrouve la fiche du bouton et celles que cite le client', () => {
    expect(ficheDuBouton("Bonjour, prévenez-moi quand les dates seront publiées : Concours d'entrée ENA Gabon", FICHES)?.slug).toBe('concours-ena-gabon')
    expect(ficheDuBouton('Bonjour, prévenez-moi quand les dates seront publiées : Inconnu', FICHES)).toBeNull()
    expect(fichesCitees(['Le concours de la beac ?'], FICHES).map((c) => c.slug)).toEqual(['concours-beac-aes', 'beac-recrutements-directs'])
    expect(fichesCitees(['Je cherche une formation en IA'], FICHES)).toEqual([])
  })
  it('n’annonce ni date passée ni date d’une session close', () => {
    const now = new Date('2026-12-31T10:00:00Z')
    expect(reponseAlerte(f('x', 'X', 'O', { date_limite: '2026-12-01' }), false, 'https://s', now)).toContain('closes')
    expect(reponseAlerte(f('x', 'X', 'O', { statut: 'clos', date_epreuve: '2027-03-01' }), false, 'https://s', now)).not.toContain('2027')
    expect(reponseAlerte(f('x', 'X', 'O', { date_limite: '2027-02-15', fiabilite: 'secondaire' }), true, 'https://s', now)).toMatch(/^X : .*15 février 2027.*à confirmer/)
  })
  it('accepte seulement les chiffres et l’adresse de la page', () => {
    const page = ['Durée : 12 mois. Casier < 3 mois. Prix : 50 000 FCFA. Clôture : 15 février 2027. copies des diplômes. Bac+4/5']
    const ok = (t: string) => problemeAvecFiches(t, page, [URL_BEAC])
    expect(ok(`Clôture le 15 février 2027, préparation à 50 000 FCFA : ${URL_BEAC}`)).toBeNull()
    expect(ok('Prévoyez les copies certifiées de vos diplômes.')).toBeNull()
    expect(ok('Cela ne garantit pas votre admission.')).toBeNull()
    expect(ok('Admission garantie.')).toBe('promise')
    expect(ok('Il faut un Bac+4/5.')).toBeNull()
    expect(ok('Clôture le 4/6.')).toBe('date')
    expect(ok('Durée : 2 mois.')).toBe('date')
    expect(ok('Prix : 150 000 FCFA.')).toBe('amount')
    expect(ok('Prix : 0 000 FCFA.')).toBe('amount')
    expect(ok(`Voir ${URL_BEAC}-faux`)).toBe('link')
    expect(ok('Voir https://autre.com')).toBe('link')
    expect(ok('Diplôme reconnu par l’État, emploi garanti.')).toBe('promise')
    expect(problemeAvecFiches('Clôture le 15 février 2027.', [], [])).not.toBeNull()
  })
})
