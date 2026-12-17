import { describe, expect, it } from 'vitest'
import type { ParticipantEntreprise } from './dossier-regles'
import {
  calculerDestinataires, lienValide, lireRelanceInput, lireReponseInput, mediane, peutEnvoyer, resumerReponses,
} from './relance-regles'

const JOUR = 86_400_000
const T0 = Date.parse('2026-12-17T10:00:00Z')
const p = (cle: string, email: string | null, prenom = 'Awa'): ParticipantEntreprise => ({ cle, prenom, email, academy_user_id: null, sessions: [] })
const AUCUN = { desinscrits: new Set<string>(), equipe: new Set<string>(), ontRepondu: new Set<string>() }

describe('calculerDestinataires', () => {
  it('garde les participants avec e-mail et compte les autres', () => {
    const r = calculerDestinataires([p('a', 'Awa@Sobraga.ga'), p('b', null)], AUCUN)
    expect(r.destinataires).toEqual([{ cle: 'a', prenom: 'Awa', email: 'awa@sobraga.ga' }])
    expect(r.sans_email).toBe(1)
  })
  it('écarte les désinscrits, les comptes d’équipe et ceux qui ont déjà répondu', () => {
    const r = calculerDestinataires([p('a', 'a@x.ga'), p('b', 'b@x.ga'), p('c', 'c@x.ga'), p('d', 'd@x.ga')], {
      desinscrits: new Set(['a@x.ga']), equipe: new Set(['b@x.ga']), ontRepondu: new Set(['c@x.ga']),
    })
    expect(r.destinataires.map((d) => d.email)).toEqual(['d@x.ga'])
    expect(r).toMatchObject({ desinscrits: 1, equipe: 1, deja_repondu: 1 })
  })
  it('n’écrit qu’une fois à la même adresse', () => {
    expect(calculerDestinataires([p('a', 'a@x.ga'), p('b', 'A@x.ga')], AUCUN).destinataires).toHaveLength(1)
  })
})

describe('peutEnvoyer', () => {
  it('autorise le premier envoi', () => {
    expect(peutEnvoyer([], T0)).toEqual({ ok: true })
  })
  it('refuse un second envoi avant 7 jours', () => {
    expect(peutEnvoyer([new Date(T0 - 6 * JOUR).toISOString()], T0).ok).toBe(false)
  })
  it('autorise le second envoi après 7 jours', () => {
    expect(peutEnvoyer([new Date(T0 - 7 * JOUR).toISOString()], T0)).toEqual({ ok: true })
  })
  it('refuse un troisième envoi', () => {
    const dates = [new Date(T0 - 30 * JOUR).toISOString(), new Date(T0 - 10 * JOUR).toISOString()]
    expect(peutEnvoyer(dates, T0)).toEqual({ ok: false, error: 'Deux relances au plus par formation.' })
  })
})

describe('lireRelanceInput', () => {
  it('accepte un objet et un message', () => {
    const r = lireRelanceInput({ objet: ' Vos ressources ', message: 'Bonjour, voici vos ressources de formation.' })
    expect(r).toEqual({ ok: true, valeurs: { objet: 'Vos ressources', message: 'Bonjour, voici vos ressources de formation.' } })
  })
  it('refuse un objet sur plusieurs lignes ou un message trop court', () => {
    expect(lireRelanceInput({ objet: 'a\nBcc: x', message: 'Bonjour, voici vos ressources.' }).ok).toBe(false)
    expect(lireRelanceInput({ objet: 'Vos ressources', message: 'court' }).ok).toBe(false)
  })
})

describe('lireReponseInput', () => {
  it('garde les temps seulement pour « fait »', () => {
    expect(lireReponseInput({ reponse: 'fait', tache: ' Compte rendu ', temps_avant_min: '45', temps_apres_min: 5 })).toEqual({
      ok: true, valeurs: { reponse: 'fait', tache: 'Compte rendu', temps_avant_min: 45, temps_apres_min: 5, question_clinique: null },
    })
    const r = lireReponseInput({ reponse: 'pas_encore', temps_avant_min: 45 })
    expect(r.ok && r.valeurs.temps_avant_min).toBeNull()
  })
  it('ignore un temps absurde', () => {
    const r = lireReponseInput({ reponse: 'fait', temps_avant_min: -3, temps_apres_min: 99999 })
    expect(r.ok && [r.valeurs.temps_avant_min, r.valeurs.temps_apres_min]).toEqual([null, null])
  })
  it('refuse une réponse inconnue', () => {
    expect(lireReponseInput({ reponse: 'peut-etre' }).ok).toBe(false)
  })
})

describe('lienValide', () => {
  it('vaut 60 jours après l’envoi', () => {
    expect(lienValide(new Date(T0 - 59 * JOUR).toISOString(), T0)).toBe(true)
    expect(lienValide(new Date(T0 - 61 * JOUR).toISOString(), T0)).toBe(false)
  })
})

describe('mediane et résumé', () => {
  it('calcule la médiane', () => {
    expect(mediane([])).toBeNull()
    expect(mediane([5, 1, 3])).toBe(3)
    expect(mediane([4, 2])).toBe(3)
  })
  it('résume les réponses', () => {
    const r = resumerReponses([
      { envoye: true, reponse: 'fait', temps_avant_min: 40, temps_apres_min: 5 },
      { envoye: true, reponse: 'fait', temps_avant_min: 60, temps_apres_min: 7 },
      { envoye: true, reponse: 'aide', temps_avant_min: null, temps_apres_min: null },
      { envoye: true, reponse: null, temps_avant_min: null, temps_apres_min: null },
      { envoye: false, reponse: null, temps_avant_min: null, temps_apres_min: null },
    ])
    expect(r).toEqual({ envoyes: 4, repondus: 3, fait: 2, pas_encore: 0, aide: 1, mediane_avant: 50, mediane_apres: 6 })
  })
})
