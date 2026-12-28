import { describe, expect, it } from 'vitest'
import { composerEmailRelance } from './relance-email'

const mail = composerEmailRelance({
  prenom: 'Awa',
  objet: 'Vos ressources',
  message: 'Vous retrouvez ici <la fiche>.\nOù en êtes-vous ?',
  suivi: 'https://www.studia.academy/dashboard/suivi/ESPACE',
  motDePasse: 'https://www.studia.academy/forgot-password',
  lien: 'https://www.studia.academy/ressources/JETON',
})

describe('composerEmailRelance', () => {
  it('salue par le prénom et mène au suivi dans le compte, avec l’aide à la première connexion et la désinscription', () => {
    expect(mail.sujet).toBe('Vos ressources')
    expect(mail.texte).toContain('Bonjour Awa,')
    for (const corps of [mail.texte, mail.html]) {
      expect(corps).toContain('https://www.studia.academy/dashboard/suivi/ESPACE')
      expect(corps).toContain('https://www.studia.academy/forgot-password')
      expect(corps).not.toContain('?r=')
    }
    expect(mail.texte).toContain('https://www.studia.academy/ressources/JETON/desinscription')
    expect(mail.entetes).toEqual({ 'List-Unsubscribe': '<https://www.studia.academy/ressources/JETON/desinscription>' })
  })
  it('échappe le message de l’admin dans la version HTML', () => {
    expect(mail.html).toContain('&lt;la fiche&gt;')
    expect(mail.html).not.toContain('<la fiche>')
  })
  it('salue sans prénom quand il est inconnu', () => {
    expect(composerEmailRelance({ prenom: null, objet: 'o', message: 'm', suivi: 'https://x/s', motDePasse: 'https://x/m', lien: 'https://x/ressources/J' }).texte).toContain('Bonjour,')
  })
})
