import { describe, expect, it } from 'vitest'
import { estIdVotant, publicationDirecte, issueVote, nbVotants, lienValidation, lirePost, messageValidation, signaturePost, validationChatId, verifierSignaturePost } from './agent'

const SECRET = 's'.repeat(40)
const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'

describe('agent marketing : règles', () => {
  it('numéro de validation lu dans l’environnement, absent = null', () => {
    expect(validationChatId({} as NodeJS.ProcessEnv)).toBeNull()
    expect(validationChatId({ MARKETING_VALIDATION_WHATSAPP: '+33 6 24 57 66 20' } as unknown as NodeJS.ProcessEnv)).toMatch(/@c\.us$/)
  })

  it('lien signé : la signature d’une publication ne vaut pas pour une autre', () => {
    const s = signaturePost(SECRET, ID)
    expect(verifierSignaturePost(SECRET, ID, s)).toBe(true)
    expect(verifierSignaturePost(SECRET, ID.replace('3f', '4f'), s)).toBe(false)
    expect(verifierSignaturePost(SECRET, ID, null)).toBe(false)
    expect(lienValidation('https://www.studia.academy/', SECRET, ID)).toBe(`https://www.studia.academy/valider-post?p=${ID}&s=${s}`)
  })

  it('publication : canaux connus, sondage de 2 à 4 options, erreurs lisibles', () => {
    const r = lirePost({ numero: 2, canaux: ['linkedin', 'inconnu'], texte: ' Bonjour ', sondage: { question: 'Q ?', options: ['A', 'B', 'C', 'D', 'E'] }, media_ids: ['x', ID] })
    expect(r).toEqual({ ok: true, post: { numero: 2, canaux: ['linkedin'], texte: 'Bonjour', sondage: { question: 'Q ?', options: ['A', 'B', 'C', 'D'] }, media_ids: [ID], publier_le: null } })
    expect(lirePost({ numero: 1, canaux: ['linkedin'], texte: 'x', sondage: { question: 'Q', options: ['A'] } })).toMatchObject({ ok: true, post: { sondage: null } })
    expect(lirePost({ numero: 0, canaux: ['linkedin'], texte: 'x' }).ok).toBe(false)
    expect(lirePost({ numero: 1, canaux: [], texte: 'x' }).ok).toBe(false)
    expect(lirePost({ numero: 1, canaux: ['facebook'], texte: '' }).ok).toBe(false)
  })

  it('message WhatsApp : numéro, canaux, texte, sondage et lien', () => {
    const m = messageValidation({ numero: 3, canaux: ['linkedin', 'facebook'], texte: 'Texte', sondage: { question: 'Q ?', options: ['Oui', 'Non'] }, media_ids: [], publier_le: null }, '2026-12-21', 'https://l')
    expect(m).toContain('Publication n° 3')
    expect(m).toContain('LinkedIn (page), Facebook')
    expect(m).toContain('📊 Sondage : Q ?')
    expect(m.trim().endsWith('https://l')).toBe(true)
  })
})

import { urlImportable } from './agent'
describe('import de média par URL', () => {
  it('https et hôtes autorisés seulement', () => {
    expect(urlImportable('https://d8j0ntlcm91z4.cloudfront.net/a/b.png')?.hostname).toBe('d8j0ntlcm91z4.cloudfront.net')
    expect(urlImportable('https://www.studia.academy/x.jpg')).not.toBeNull()
    expect(urlImportable('http://www.studia.academy/x.jpg')).toBeNull()
    expect(urlImportable('https://evil.example.com/x.jpg')).toBeNull()
    expect(urlImportable('https://studia.academy.evil.com/x.jpg')).toBeNull()
    expect(urlImportable('https://169.254.169.254/latest')).toBeNull()
    expect(urlImportable(42)).toBeNull()
  })

  it('groupe WhatsApp accepté comme discussion de validation', () => {
    expect(validationChatId({ MARKETING_VALIDATION_WHATSAPP: '120363401234567890@g.us' } as unknown as NodeJS.ProcessEnv)).toBe('120363401234567890@g.us')
  })

  it('vote : 3 oui valident, 3 non sur 5 refusent, sinon en attente', () => {
    expect(issueVote(['valide', 'valide'], 5)).toBe('en_attente')
    expect(issueVote(['valide', 'refuse', 'valide', 'valide'], 5)).toBe('valide')
    expect(issueVote(['refuse', 'refuse', 'valide'], 5)).toBe('en_attente')
    expect(issueVote(['refuse', 'refuse', 'refuse'], 5)).toBe('refuse')
  })

  it('votants : 5 par défaut, identifiant anonyme au format UUID', () => {
    expect(nbVotants({} as NodeJS.ProcessEnv)).toBe(5)
    expect(nbVotants({ MARKETING_NB_VOTANTS: '7' } as unknown as NodeJS.ProcessEnv)).toBe(7)
    expect(estIdVotant(ID)).toBe(true)
    expect(estIdVotant('33624576620')).toBe(false)
  })

  it('publication directe seulement si la variable vaut 1', () => {
    expect(publicationDirecte({} as NodeJS.ProcessEnv)).toBe(false)
    expect(publicationDirecte({ MARKETING_PUBLICATION_DIRECTE: '1' } as unknown as NodeJS.ProcessEnv)).toBe(true)
  })
})
