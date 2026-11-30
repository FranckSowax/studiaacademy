import { describe, expect, it } from 'vitest'
import { messageAcheteur, messageBeneficiaire } from './messages'

const CADEAU = { titre: 'Excel pour les pros', acheteur: 'Jean Client', message: 'Bon anniversaire <b>Awa</b> !', evenement: null }
const LIEN = 'https://www.studia.academy/cadeau/' + 'a'.repeat(64)

describe('message au bénéficiaire', () => {
  it('dit qui offre quoi, reprend le mot personnel et le lien', () => {
    const m = messageBeneficiaire({ ...CADEAU, prenom: 'Awa', lien: LIEN })
    expect(m.sujet).toBe('Jean Client vous offre une formation Studia Academy')
    for (const texte of [m.texte, m.whatsapp]) {
      expect(texte).toContain('Awa')
      expect(texte).toContain('Excel pour les pros')
      expect(texte).toContain('Bon anniversaire <b>Awa</b> !')
      expect(texte).toContain(LIEN)
    }
  })
  it('le mot personnel est échappé dans la version HTML', () => {
    const m = messageBeneficiaire({ ...CADEAU, prenom: 'Awa', lien: LIEN })
    expect(m.html).toContain('Bon anniversaire &lt;b&gt;Awa&lt;/b&gt; !')
    expect(m.html).not.toContain('<b>Awa</b>')
  })
  it('sans mot personnel : aucune ligne vide à sa place ; événement : la date est rappelée', () => {
    const m = messageBeneficiaire({ ...CADEAU, message: null, evenement: 'samedi 6 décembre 2026, Libreville', prenom: 'Awa', lien: LIEN })
    expect(m.texte).toContain('samedi 6 décembre 2026, Libreville')
    expect(m.texte).not.toMatch(/\n{3,}/)
  })
})

describe('récapitulatif à l’acheteur', () => {
  it('liste les bénéficiaires et le total', () => {
    const m = messageAcheteur({ titre: 'Excel pour les pros', acheteur: 'Jean Client', montant: 190_000, beneficiaires: ['Awa Ndong', 'Paul Obiang'] })
    expect(m.sujet).toBe('Votre cadeau est envoyé')
    expect(m.texte).toContain('Awa Ndong')
    expect(m.texte).toContain('Paul Obiang')
    expect(m.texte).toMatch(/190[\s  ]000 FCFA/)
  })
})
