import { describe, expect, it } from 'vitest'
import {
  autoriseAgent,
  avecLien,
  CreationSchema,
  envoiAutomatique,
  heureOuvree,
  lienDesinscription,
  nomComparable,
  piedEmail,
  plafonds,
  REPERE_LIEN,
  verifierDesinscription,
} from './regles'

const SECRET = 'x'.repeat(40)
const CONTACT = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'

describe('nomComparable', () => {
  it('ignore accents, ponctuation, casse et forme juridique', () => {
    expect(nomComparable('S.E.E.G. SA')).toBe(nomComparable('seeg'))
    expect(nomComparable('Société Générale Gabon')).toBe(nomComparable('SOCIETE GENERALE  GABON'))
    expect(nomComparable('Brasserie du Nord')).not.toBe(nomComparable('Brasserie du Sud'))
  })
})

describe('mode d’envoi', () => {
  it('envoi automatique sauf PROSPECTION_ENVOI_AUTO=0', () => {
    expect(envoiAutomatique({} as NodeJS.ProcessEnv)).toBe(true)
    expect(envoiAutomatique({ PROSPECTION_ENVOI_AUTO: '0' } as unknown as NodeJS.ProcessEnv)).toBe(false)
  })
  it('plafonds 20 emails et 10 WhatsApp par défaut, réglables', () => {
    expect(plafonds({} as NodeJS.ProcessEnv)).toEqual({ email: 20, whatsapp: 10 })
    expect(plafonds({ PROSPECTION_EMAILS_PAR_JOUR: '5', PROSPECTION_WHATSAPP_PAR_JOUR: 'abc' } as unknown as NodeJS.ProcessEnv)).toEqual({ email: 5, whatsapp: 10 })
  })
  it('heures ouvrées à Libreville (UTC+1), du lundi au vendredi, 8 h-18 h', () => {
    expect(heureOuvree(new Date('2027-01-04T07:00:00Z'))).toBe(true) // lundi 8 h à Libreville
    expect(heureOuvree(new Date('2027-01-04T06:59:00Z'))).toBe(false) // lundi 7 h 59
    expect(heureOuvree(new Date('2027-01-08T16:59:00Z'))).toBe(true) // vendredi 17 h 59
    expect(heureOuvree(new Date('2027-01-08T17:00:00Z'))).toBe(false) // vendredi 18 h
    expect(heureOuvree(new Date('2027-01-09T10:00:00Z'))).toBe(false) // samedi
  })
})

describe('accès de l’agent', () => {
  it('exige la clé exacte en Bearer', () => {
    expect(autoriseAgent(`Bearer ${SECRET}`, SECRET)).toBe(true)
    expect(autoriseAgent(`Bearer ${SECRET}x`, SECRET)).toBe(false)
    expect(autoriseAgent(SECRET, SECRET)).toBe(false)
    expect(autoriseAgent(null, SECRET)).toBe(false)
    expect(autoriseAgent(`Bearer ${SECRET}`, null)).toBe(false)
  })
})

describe('désinscription', () => {
  it('le lien signé est vérifié, une signature d’un autre contact est refusée', () => {
    const lien = new URL(lienDesinscription(SECRET, CONTACT, { NEXT_PUBLIC_APP_URL: 'https://www.studia.academy' } as unknown as NodeJS.ProcessEnv))
    expect(lien.pathname).toBe('/desinscription')
    expect(verifierDesinscription(SECRET, lien.searchParams.get('c'), lien.searchParams.get('s'))).toBe(true)
    expect(verifierDesinscription(SECRET, '00000000-0000-4000-8000-000000000000', lien.searchParams.get('s'))).toBe(false)
    expect(verifierDesinscription('y'.repeat(40), CONTACT, lien.searchParams.get('s'))).toBe(false)
  })
  it('le pied d’email nomme l’expéditeur, l’origine des coordonnées et le lien', () => {
    const pied = piedEmail('https://x/stop', 'https://www.exemple.ga/equipe')
    expect(pied).toContain('Studia Academy')
    expect(pied).toContain('exemple.ga')
    expect(pied).toContain('https://x/stop')
  })
})

describe('avecLien', () => {
  it('remplace le repère, ou refuse si le lien manque', () => {
    expect(avecLien(`Voici : ${REPERE_LIEN}`, 'https://l')).toBe('Voici : https://l')
    expect(avecLien(`Voici : ${REPERE_LIEN}`, null)).toBeNull()
    expect(avecLien('Sans lien', null)).toBe('Sans lien')
  })
})

describe('CreationSchema', () => {
  const base = {
    fiche: {},
    score: 72,
    brief: { resume: 'R', potentiel: 'P', sources: [{ url: 'https://exemple.ga' }] },
    contacts: [{ nom: 'Awa Ndong', email: 'awa@exemple.ga', source_url: 'https://exemple.ga/equipe' }],
  }
  it('accepte une création complète', () => {
    expect(CreationSchema.safeParse(base).success).toBe(true)
  })
  it('refuse un contact sans source, ou sans aucun canal', () => {
    expect(CreationSchema.safeParse({ ...base, contacts: [{ nom: 'A', email: 'a@b.ga' }] }).success).toBe(false)
    expect(CreationSchema.safeParse({ ...base, contacts: [{ nom: 'A', source_url: 'https://exemple.ga' }] }).success).toBe(false)
  })
  it('refuse un brief sans source et un score hors bornes', () => {
    expect(CreationSchema.safeParse({ ...base, brief: { ...base.brief, sources: [] } }).success).toBe(false)
    expect(CreationSchema.safeParse({ ...base, score: 101 }).success).toBe(false)
  })
})
