import { describe, expect, it } from 'vitest'
import { accrocheRh, apercuEmailRh, composerEmailRh, exemplesIa, LIEN_A_VENIR, origineContact, type VariablesEmailRh } from './email-rh'

const V: VariablesEmailRh = {
  entreprise: 'Exemple SA', contact_nom: 'Awa Test', accroche: 'Vous pilotez la formation chez Exemple SA.', exemples_ia: exemplesIa('industrie'),
  origine_contact: 'Origine.', lien_diagnostic: 'https://site.test/d/abc?a=1&b=2', lien_essai: 'https://site.test/essai/j', lien_desinscription: 'https://site.test/stop',
}

describe('composerEmailRh', () => {
  it('compose objet, texte et HTML sans laisser de repère', () => {
    const e = composerEmailRh(V)
    expect(e.sujet).toBe('Exemple SA : par où commencer avec l’IA ?')
    for (const v of [V.contact_nom, V.accroche, V.lien_essai, V.lien_desinscription, V.origine_contact]) {
      expect(e.texte).toContain(v)
      expect(e.html).toContain(v)
    }
    expect(e.texte).toContain(V.lien_diagnostic)
    expect(e.html).toContain('href="https://site.test/d/abc?a=1&amp;b=2"')
    expect(e.html + e.texte + e.sujet).not.toContain('{{')
    expect(e.html).toContain('https://www.studia.academy/logo-email.png')
    // La couverture de la formation ouvre l'essai, comme le bouton.
    expect(e.html).toMatch(/<a href="https:\/\/site\.test\/essai\/j"[^>]*><img src="https:\/\/www\.studia\.academy\/clavier-express-email\.jpg"/)
  })
  it('affiche un nom d’entreprise en balises comme du texte', () => {
    const { html, texte } = composerEmailRh({ ...V, entreprise: '<b>A & B</b>' })
    expect(html).toContain('&lt;b&gt;A &amp; B&lt;/b&gt;')
    expect(html).not.toContain('<b>A')
    expect(texte).toContain('<b>A & B</b>')
  })
  it('refuse une variable manquante, vide, ou qui contient un repère', () => {
    expect(() => composerEmailRh({ ...V, lien_essai: '' })).toThrow('lien_essai')
    expect(() => composerEmailRh({ ...V, accroche: undefined as never })).toThrow('accroche')
    expect(() => composerEmailRh({ ...V, accroche: 'Bonjour {{prenom}}' })).toThrow()
  })
  it('ne montre aucun lien réel dans l’aperçu', () => {
    const { entreprise, contact_nom, accroche, exemples_ia, origine_contact } = V
    const e = apercuEmailRh({ entreprise, contact_nom, accroche, exemples_ia, origine_contact }, 'Objet')
    expect(e.texte.split(LIEN_A_VENIR)).toHaveLength(4)
    expect(e.html).not.toContain(`href="${LIEN_A_VENIR}"`)
  })
})

describe('accrocheRh', () => {
  it.each([
    ['Responsable formation groupe', 'Vous pilotez la formation chez Zeta.'],
    ['Directrice des ressources humaines', 'Vous dirigez les ressources humaines de Zeta.'],
    ['Chef du département juridique et RH', 'Vous dirigez les ressources humaines de Zeta.'],
    ['Responsable RH', 'Vous travaillez aux ressources humaines de Zeta.'],
    ['Directeur adjoint des ressources humaines', 'Vous travaillez aux ressources humaines de Zeta.'],
    ['Chef de service gestion des carrières', 'Vous travaillez aux ressources humaines de Zeta.'],
  ])('%s', (fonction, debut) => {
    expect(accrocheRh(fonction, 'Zeta')).toMatch(new RegExp(`^${debut}`))
  })
  it('élide devant une voyelle et ne devine pas un autre métier', () => {
    expect(accrocheRh('Directeur RH', 'Exemple')).toContain('humaines d’Exemple.')
    expect(accrocheRh('Directeur commercial', 'Exemple')).toBeNull()
    expect(accrocheRh(null, 'Exemple')).toBeNull()
  })
})

it('dit l’origine exacte de l’adresse, ou rien', () => {
  const linkedin = 'https://www.linkedin.com/in/test'
  expect(origineContact({ email_origine: 'service', source_url: linkedin })).toContain('service de recherche de contacts')
  expect(origineContact({ email_origine: 'publie', source_url: linkedin, email_source_url: 'https://www.exemple.test/contact' })).toContain('publiées sur exemple.test.')
  expect(origineContact({ email_origine: 'publie', source_url: linkedin })).toBeNull()
})
