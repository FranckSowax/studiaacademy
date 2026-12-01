import { describe, expect, it } from 'vitest'
import {
  ajouterSaisieLibre, attenteAvantRelance, bilan, construireEnvoi, ecrireSauvegarde, etatInitial, issueEnvoi, lireSauvegarde, peutContinuer,
  RELANCE_AUTO_MIN_MS, tacheVide, VERSION_SAUVEGARDE, type EtatQuestionnaire,
} from './questionnaire'

const complet = (): EtatQuestionnaire => ({
  ...etatInitial('1762850000000-k3j9x2ab'),
  dept: 'maint', fonction: 'Technicien', level: 2,
  taches: [
    { ...tacheVide('maint_interventions', "Comptes rendus d'intervention", false), freq: 'jour', dur: 'd22', source: ['oral'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] },
    { ...tacheVide('libre-1', 'Suivi du magasin', true), freq: 'semaine', dur: 'd90', source: ['excel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['alerter'] },
  ],
  interests: ['organisation'],
})

describe('peutContinuer', () => {
  it('exige département, fonction et niveau au profil', () => {
    const e = etatInitial('cid-12345678')
    expect(peutContinuer(e, 'profil')).toBe(false)
    expect(peutContinuer({ ...e, dept: 'maint', fonction: 'Te', level: 0 }, 'profil')).toBe(true)
    expect(peutContinuer({ ...e, dept: 'autre', deptLibre: '', fonction: 'Technicien', level: 0 }, 'profil')).toBe(false)
    expect(peutContinuer({ ...e, dept: 'autre', deptLibre: 'Eaux', fonction: 'Technicien', level: 0 }, 'profil')).toBe(true)
  })
  it('exige 1 à 3 tâches, puis fréquence et durée pour chacune', () => {
    const e = complet()
    expect(peutContinuer({ ...e, taches: [] }, 'taches')).toBe(false)
    expect(peutContinuer(e, 'taches')).toBe(true)
    expect(peutContinuer(e, 'detail', 0)).toBe(true)
    expect(peutContinuer({ ...e, taches: [{ ...e.taches[0], dur: null }] }, 'detail', 0)).toBe(false)
  })
})

describe('bilan', () => {
  it('calcule heures, jours, potentiel moyen, badge et classement', () => {
    const b = bilan(complet())
    expect(b.totalHeures).toBe(84 + 69)
    expect(b.jours).toBe(19)
    expect(b.taches.map((t) => t.potentiel)).toEqual([80, 67])
    expect(b.potentielMoyen).toBe(74)
    expect(b.badge.id).toBe('explorateur')
    expect(b.taches[0].label).toBe("Comptes rendus d'intervention")
  })
  it('classe par heures × potentiel décroissant', () => {
    const e = complet()
    const b = bilan({ ...e, taches: [e.taches[1], e.taches[0]] })
    expect(b.taches.map((t) => t.heures)).toEqual([84, 69])
  })
})

describe('construireEnvoi', () => {
  it('produit le corps attendu par le serveur', () => {
    const corps = construireEnvoi(complet())
    expect(corps).toMatchObject({ v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: 'Technicien', level: 2 })
    expect(corps.tasks[0]).toMatchObject({ id: 'maint_interventions', freq: 'jour', dur: 'd22' })
    expect(corps.tasks[1]).toMatchObject({ id: 'libre', label: 'Suivi du magasin' })
    expect(Object.keys(corps)).not.toContain('etape')
  })
})

const CID = '1762850000000-k3j9x2ab'
const sauver = (etat: unknown, version: number = VERSION_SAUVEGARDE) => JSON.stringify({ version, etat })

describe('lireSauvegarde', () => {
  it('relit une sauvegarde valide et rejette le reste', () => {
    const e = complet()
    expect(lireSauvegarde(sauver(e))).toEqual({ type: 'en_cours', etat: e })
    expect(lireSauvegarde(sauver(e, 0))).toBeNull()
    expect(lireSauvegarde('{cassé')).toBeNull()
    expect(lireSauvegarde(null)).toBeNull()
    expect(lireSauvegarde('null')).toBeNull()
    expect(lireSauvegarde('[]')).toBeNull()
    expect(lireSauvegarde(sauver(null))).toBeNull()
    expect(lireSauvegarde(sauver({ cid: 'x' }))).toBeNull()
    expect(lireSauvegarde(sauver({ ...e, cid: 'avec espace et accent é' }))).toBeNull()
  })
  it('relit ce que le questionnaire écrit lui-même', () => {
    const e = { ...complet(), etape: 'detail' as const, indexTache: 1 }
    expect(lireSauvegarde(ecrireSauvegarde(e))).toEqual({ type: 'en_cours', etat: e })
  })
  it('complète une sauvegarde partielle avec l’état initial', () => {
    expect(lireSauvegarde(sauver({ cid: CID, etape: 'profil', fonction: 'Technicien' }))).toEqual({
      type: 'en_cours',
      etat: { ...etatInitial(CID), etape: 'profil', fonction: 'Technicien' },
    })
    const lu = lireSauvegarde(sauver({ cid: CID, etape: 'taches', taches: [{ id: 'emails', label: 'E-mails' }] }))
    expect(lu).toEqual({ type: 'en_cours', etat: { ...etatInitial(CID), etape: 'taches', taches: [tacheVide('emails', 'E-mails', false)] } })
  })
  it('ne garde aucun champ inconnu', () => {
    const lu = lireSauvegarde(sauver({ ...complet(), intrus: 'x', taches: [{ ...complet().taches[0], intrus: 'y' }] }))
    expect(JSON.stringify(lu)).not.toContain('intrus')
  })
  it('rejette une étape inconnue et les champs du mauvais type', () => {
    const e = complet()
    const invalides: Record<string, unknown>[] = [
      { etape: 'fin' }, { etape: 3 }, { indexTache: -1 }, { indexTache: 1.5 }, { indexTache: '0' },
      { fonction: 12 }, { fonction: null }, { dept: {} }, { deptLibre: [] }, { question: 5 },
      { famille: 4 }, { level: '2' }, { level: 7 }, { level: 1.5 },
      { taches: 'emails' }, { taches: [null] }, { taches: ['emails'] }, { taches: [{ id: 'emails' }] }, { taches: [{ id: 3, label: 'E-mails' }] },
      { taches: [{ ...e.taches[0], custom: 'oui' }] }, { taches: [{ ...e.taches[0], freq: 'parfois' }] }, { taches: [{ ...e.taches[0], dur: 22 }] },
      { taches: [{ ...e.taches[0], format: 'jamais' }] }, { taches: [{ ...e.taches[0], source: 'oral' }] }, { taches: [{ ...e.taches[0], pain: [3] }] },
      { taches: [{ ...e.taches[0], wish: {} }] }, { taches: [{ ...e.taches[0], audience: null }] }, { taches: [{ ...e.taches[0], ideal: 4 }] },
      { taches: [e.taches[0], e.taches[1], e.taches[0], e.taches[1]] },
      { interests: 'organisation' }, { formatPref: [1] }, { brakes: {} }, { envoye: 'oui' },
    ]
    for (const ecart of invalides) {
      expect(lireSauvegarde(sauver({ ...e, ...ecart })), JSON.stringify(ecart)).toBeNull()
    }
  })
  it('ramène à l’écran des tâches un détail dont la tâche n’existe plus', () => {
    const e = complet()
    const lu = lireSauvegarde(sauver({ ...e, etape: 'detail', indexTache: 2 }))
    expect(lu).toEqual({ type: 'en_cours', etat: { ...e, etape: 'taches', indexTache: 0 } })
    const sansTache = lireSauvegarde(sauver({ ...e, etape: 'detail', indexTache: 0, taches: [] }))
    expect(sansTache).toMatchObject({ type: 'en_cours', etat: { etape: 'taches', indexTache: 0 } })
    // Dans les bornes : rien ne bouge.
    expect(lireSauvegarde(sauver({ ...e, etape: 'detail', indexTache: 1 }))).toEqual({ type: 'en_cours', etat: { ...e, etape: 'detail', indexTache: 1 } })
  })
})

describe('sauvegarde après envoi (poste partagé)', () => {
  const envoye = { ...complet(), etape: 'bilan' as const, question: 'Question sentinelle', envoye: true }

  it('n’écrit que la version, l’identifiant du navigateur et le drapeau d’envoi', () => {
    const texte = ecrireSauvegarde(envoye)
    expect(JSON.parse(texte)).toEqual({ version: VERSION_SAUVEGARDE, etat: { cid: CID, envoye: true } })
    for (const sentinelle of ['Technicien', 'maint', 'Suivi du magasin', 'Question sentinelle', 'organisation', 'bilan']) {
      expect(texte).not.toContain(sentinelle)
    }
  })
  it('est relue comme « déjà envoyé », avec le même identifiant de navigateur', () => {
    expect(lireSauvegarde(ecrireSauvegarde(envoye))).toEqual({ type: 'envoye', cid: CID })
  })
  it('ne rend rien des réponses d’une ancienne sauvegarde complète marquée envoyée', () => {
    const lu = lireSauvegarde(sauver(envoye))
    expect(lu).toEqual({ type: 'envoye', cid: CID })
    expect(JSON.stringify(lu)).not.toContain('Technicien')
  })
  it('garde tout tant que l’envoi n’a pas réussi', () => {
    const enAttente = { ...envoye, envoye: false }
    expect(lireSauvegarde(ecrireSauvegarde(enAttente))).toEqual({ type: 'en_cours', etat: enAttente })
  })
})

describe('ajouterSaisieLibre', () => {
  const [a, b] = complet().taches
  const c = tacheVide('emails', 'E-mails', false)

  it('ajoute la tâche tapée mais pas encore ajoutée', () => {
    expect(ajouterSaisieLibre([a], '  Suivi des stocks ', 'libre-9')).toEqual({ ok: true, taches: [a, tacheVide('libre-9', 'Suivi des stocks', true)] })
    expect(ajouterSaisieLibre([], 'Inventaire', 'libre-9')).toEqual({ ok: true, taches: [tacheVide('libre-9', 'Inventaire', true)] })
  })
  it('laisse les tâches telles quelles quand le champ est vide ou trop court', () => {
    expect(ajouterSaisieLibre([a, b], '', 'libre-9')).toEqual({ ok: true, taches: [a, b] })
    expect(ajouterSaisieLibre([a, b], '  ab ', 'libre-9')).toEqual({ ok: true, taches: [a, b] })
    expect(ajouterSaisieLibre([a, b, c], 'ab', 'libre-9')).toEqual({ ok: true, taches: [a, b, c] })
  })
  it('refuse quand il n’y a plus de place', () => {
    expect(ajouterSaisieLibre([a, b, c], 'Suivi des stocks', 'libre-9')).toEqual({ ok: false })
  })
})

describe('envoi et relance', () => {
  it('classe la réponse du serveur : seuls 400, 409 et 413 sont définitifs', () => {
    expect(issueEnvoi(200)).toBe('ok')
    expect(issueEnvoi(409)).toBe('clos')
    expect(issueEnvoi(400)).toBe('refuse')
    expect(issueEnvoi(413)).toBe('refuse')
    for (const statut of [404, 408, 429, 500, 502, 503, 504]) expect(issueEnvoi(statut)).toBe('echec')
  })
  it('espace les relances automatiques d’au moins 15 secondes', () => {
    expect(RELANCE_AUTO_MIN_MS).toBe(15_000)
    expect(attenteAvantRelance(100_000, 100_000)).toBe(15_000)
    expect(attenteAvantRelance(104_000, 100_000)).toBe(11_000)
    expect(attenteAvantRelance(115_000, 100_000)).toBe(0)
    expect(attenteAvantRelance(900_000, 100_000)).toBe(0)
    // Jamais d'essai encore : la relance peut partir.
    expect(attenteAvantRelance(100_000, null)).toBe(0)
    // Horloge reculée : on n'attend jamais plus que l'intervalle.
    expect(attenteAvantRelance(50_000, 100_000)).toBe(15_000)
  })
})
