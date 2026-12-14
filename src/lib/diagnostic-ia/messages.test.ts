import { afterEach, describe, expect, it, vi } from 'vitest'
import { lienQuestionnaire, messageDiffusion, messageInvitationProspect, messagePublication, messageRelance } from './messages'

afterEach(() => vi.unstubAllEnvs())

describe('messages du diagnostic', () => {
  it('construit le lien court sans double barre', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://www.studia.academy/')
    expect(lienQuestionnaire('k7m2xq9d')).toBe('https://www.studia.academy/d/k7m2xq9d')
  })
  it('annonce la publication au gérant avec le lien', () => {
    const m = messagePublication('Brasserie du Nord', 'https://x.test/d/abc23456')
    expect(m.sujet).toBe('Votre diagnostic IA est prêt à partager')
    expect(m.texte).toContain('Brasserie du Nord')
    expect(m.texte).toContain('https://x.test/d/abc23456')
    expect(m.whatsapp).toContain('https://x.test/d/abc23456')
  })
  it('prépare le message à transférer aux équipes et la relance, sans nommer d’outil', () => {
    for (const texte of [messageDiffusion('Brasserie du Nord', 'https://x.test/d/abc23456'), messageRelance('https://x.test/d/abc23456')]) {
      expect(texte).toContain('https://x.test/d/abc23456')
      expect(texte).toContain('8 minutes')
      expect(texte.toLowerCase()).not.toMatch(/copilot|chatgpt|gemini/)
    }
    expect(messageDiffusion('Brasserie du Nord', 'l')).toContain('confidentielles')
  })
  it('invite un dirigeant prospecté : gratuit, 8 minutes, confidentiel, avec le lien et une sortie', () => {
    const m = messageInvitationProspect('Brasserie du Nord', 'Mme Ndong', 'https://x.test/d/abc23456')
    expect(m.sujet).toContain('Brasserie du Nord')
    for (const texte of [m.email, m.whatsapp]) {
      expect(texte).toContain('Bonjour Mme Ndong,')
      expect(texte).toContain('https://x.test/d/abc23456')
      expect(texte).toContain('8 minutes')
      expect(texte).toContain('gratuit')
      expect(texte).toContain('confidentielles')
      expect(texte.toLowerCase()).not.toMatch(/copilot|chatgpt|gemini/)
    }
    expect(m.email).toContain('STOP')
    expect(messageInvitationProspect('Brasserie du Nord', '  ', 'l').email.startsWith('Bonjour,')).toBe(true)
  })
})
