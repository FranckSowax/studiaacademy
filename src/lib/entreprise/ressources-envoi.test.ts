import { describe, expect, it, vi } from 'vitest'
import {
  envoyerRessources, MESSAGE_PLUSIEURS_FICHIERS, MESSAGE_SESSION_EXPIREE, messageBilan, refusEnvoiGroupe, type SaisieRessource,
} from './ressources-envoi'

const URL_ENVOI = '/api/admin/entreprise/e1/ressources'
const saisie = (s: Partial<SaisieRessource> = {}): SaisieRessource => ({ groupe: 'documents', titre: '', texte: '', demandes: '', ...s })
const fichier = (nom: string, taille = 3) => new File(['a'.repeat(taille)], nom, { type: 'text/csv' })
const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json' } })
type Envoyer = NonNullable<Parameters<typeof envoyerRessources>[0]['envoyer']>
const faux = (reponses: (() => Response | Promise<Response>)[]) => {
  let i = 0
  return vi.fn<Envoyer>(async () => reponses[Math.min(i++, reponses.length - 1)]())
}
const corps = (appel: Parameters<Envoyer>) => appel[1]?.body as FormData

describe('refusEnvoiGroupe', () => {
  it('laisse passer zéro ou un fichier, quelle que soit la saisie', () => {
    expect(refusEnvoiGroupe(saisie({ groupe: 'demandes', texte: 'note', demandes: 'a' }), 1)).toBeNull()
    expect(refusEnvoiGroupe(saisie({ groupe: 'fiche', texte: 'note' }), 0)).toBeNull()
  })
  it('accepte plusieurs fichiers dans Documents, sans texte ni demandes', () => {
    expect(refusEnvoiGroupe(saisie({ texte: '  ', demandes: '\n' }), 3)).toBeNull()
  })
  it('refuse plusieurs fichiers avec une autre rubrique, un texte ou des demandes', () => {
    expect(refusEnvoiGroupe(saisie({ groupe: 'exercices' }), 2)).toBe(MESSAGE_PLUSIEURS_FICHIERS)
    expect(refusEnvoiGroupe(saisie({ texte: 'Consigne' }), 2)).toBe(MESSAGE_PLUSIEURS_FICHIERS)
    expect(refusEnvoiGroupe(saisie({ demandes: 'Résume' }), 2)).toBe(MESSAGE_PLUSIEURS_FICHIERS)
  })
})

describe('envoyerRessources', () => {
  it('envoie un fichier par requête, l’un après l’autre', async () => {
    const envoyer = faux([() => json({ ok: true })])
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie(), fichiers: [fichier('a.csv'), fichier('b.csv')], envoyer })
    expect(bilan).toEqual({ ajoutees: 2, erreurs: [] })
    expect(envoyer).toHaveBeenCalledTimes(2)
    expect(envoyer.mock.calls.map((a) => (corps(a).get('fichier') as File).name)).toEqual(['a.csv', 'b.csv'])
    expect(envoyer.mock.calls.every((a) => a[0] === URL_ENVOI && a[1]?.method === 'POST' && corps(a).get('espace_id') === 'esp')).toBe(true)
    expect(envoyer.mock.calls.every((a) => corps(a).getAll('fichier').length === 1)).toBe(true)
  })
  it('laisse le titre vide quand il y a plusieurs fichiers : chacun prend son nom', async () => {
    const envoyer = faux([() => json({ ok: true })])
    await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie({ titre: 'Commun' }), fichiers: [fichier('a.csv'), fichier('b.csv')], envoyer })
    expect(envoyer.mock.calls.map((a) => corps(a).get('titre'))).toEqual(['', ''])
  })
  it('envoie une seule requête sans fichier, avec le texte et les demandes', async () => {
    const envoyer = faux([() => json({ ok: true })])
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie({ groupe: 'demandes', titre: 'Les 10', demandes: 'a\nb' }), fichiers: [], envoyer })
    expect(bilan).toEqual({ ajoutees: 1, erreurs: [] })
    const envoye = corps(envoyer.mock.calls[0])
    expect([envoye.get('groupe'), envoye.get('titre'), envoye.get('demandes'), envoye.get('fichier')]).toEqual(['demandes', 'Les 10', 'a\nb', null])
  })
  it('cumule les ressources ajoutées et les erreurs, nommées par fichier', async () => {
    const envoyer = faux([() => json({ ok: true }), () => json({ ok: false, error: 'Type de fichier refusé.' }, 400), () => json({ ok: true })])
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie(), fichiers: [fichier('a.csv'), fichier('b.csv'), fichier('c.csv')], envoyer })
    expect(bilan).toEqual({ ajoutees: 2, erreurs: ['b.csv : Type de fichier refusé.'] })
  })
  it('n’envoie pas un fichier trop lourd ou d’un type refusé', async () => {
    const envoyer = faux([() => json({ ok: true })])
    const lourd = { name: 'gros.pdf', size: 11 * 1024 * 1024 } as File
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie(), fichiers: [lourd, fichier('macro.exe'), fichier('ok.csv')], envoyer })
    expect(envoyer).toHaveBeenCalledTimes(1)
    expect(bilan.ajoutees).toBe(1)
    expect(bilan.erreurs).toEqual(['gros.pdf : Fichier trop lourd : 10 Mo au plus.', 'macro.exe : Type de fichier refusé. Acceptés : pdf, txt, csv, xlsx, docx.'])
  })
  it('signale la session expirée quand la réponse n’est pas du JSON, et s’arrête là', async () => {
    const envoyer = faux([() => json({ ok: true }), () => new Response('<html>Connexion</html>', { headers: { 'content-type': 'text/html' } })])
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie(), fichiers: [fichier('a.csv'), fichier('b.csv'), fichier('c.csv')], envoyer })
    expect(bilan).toEqual({ ajoutees: 1, erreurs: [MESSAGE_SESSION_EXPIREE] })
    expect(envoyer).toHaveBeenCalledTimes(2)
  })
  it('signale la session expirée quand la requête a été redirigée', async () => {
    const redirigee = json({ ok: true })
    Object.defineProperty(redirigee, 'redirected', { value: true })
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie(), fichiers: [fichier('a.csv')], envoyer: faux([() => redirigee]) })
    expect(bilan).toEqual({ ajoutees: 0, erreurs: [MESSAGE_SESSION_EXPIREE] })
  })
  it('s’arrête sur une panne de réseau', async () => {
    const envoyer = faux([() => Promise.reject(new Error('réseau'))])
    const bilan = await envoyerRessources({ url: URL_ENVOI, espaceId: 'esp', saisie: saisie(), fichiers: [fichier('a.csv'), fichier('b.csv')], envoyer })
    expect(bilan).toEqual({ ajoutees: 0, erreurs: ['Envoi impossible. Vérifiez la connexion et réessayez.'] })
    expect(envoyer).toHaveBeenCalledTimes(1)
  })
})

describe('messageBilan', () => {
  it('compte les ressources ajoutées', () => {
    expect(messageBilan({ ajoutees: 1, erreurs: [] })).toEqual({ ok: true, texte: '1 ressource ajoutée.' })
    expect(messageBilan({ ajoutees: 3, erreurs: [] })).toEqual({ ok: true, texte: '3 ressources ajoutées.' })
  })
  it('ajoute les erreurs après le compte', () => {
    expect(messageBilan({ ajoutees: 2, erreurs: ['b.csv : refusé.', MESSAGE_SESSION_EXPIREE] })).toEqual({
      ok: false, texte: `2 ressources ajoutées. b.csv : refusé. ${MESSAGE_SESSION_EXPIREE}`,
    })
    expect(messageBilan({ ajoutees: 0, erreurs: ['Rubrique inconnue.'] })).toEqual({ ok: false, texte: 'Rubrique inconnue.' })
  })
})
