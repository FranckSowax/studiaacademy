import { describe, expect, it } from 'vitest'
import { lireMotif, messageErreurSql } from './paiements-actions-regles'

describe('motif', () => {
  it('obligatoire, nettoyé, limité à 300 caractères', () => {
    expect(lireMotif('  Montant contrôlé dans le portail  ')).toBe('Montant contrôlé dans le portail')
    expect(lireMotif('')).toBeNull()
    expect(lireMotif('   ')).toBeNull()
    expect(lireMotif(undefined)).toBeNull()
    expect(lireMotif('x'.repeat(400))).toHaveLength(300)
  })
})

describe('erreurs SQL', () => {
  it('traduit les exceptions des fonctions', () => {
    expect(messageErreurSql('CIBLE_INTROUVABLE')).toBe('Le dossier réglé par ce paiement est introuvable.')
    expect(messageErreurSql('ERROR: RESERVATION_ANNULEE')).toMatch(/annulée/)
  })
  it('cadeau annulé : dit quoi faire à la place', () => {
    expect(messageErreurSql('ERROR: CADEAU_ANNULE')).toBe(
      'Ce cadeau a été annulé et ses places rendues : classez le paiement sans suite ou marquez-le remboursé.',
    )
  })
  it('formation complète : dit quoi faire au lieu de « réessayez »', () => {
    expect(messageErreurSql('FORMATION_COMPLETE')).toMatch(/complète/)
  })
  it('message générique sinon, sans détail technique', () => {
    expect(messageErreurSql('duplicate key value violates…')).toBe('Action impossible pour le moment. Réessayez.')
    expect(messageErreurSql(null)).toBe('Action impossible pour le moment. Réessayez.')
  })
})
