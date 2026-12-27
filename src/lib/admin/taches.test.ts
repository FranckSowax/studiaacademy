import { describe, expect, it } from 'vitest'
import {
  fenetre, tachesConcours, tachesCourriers, tachesMessages, tachesPublications, tachesRh, tachesSuites, tachesWhatsApp,
  type LigneEntreprise, type LigneMessage, type LigneRelance,
} from './taches'
import type { ContactRh } from '@/lib/prospection/rh'
import { fenetresExemple } from './taches-demo'

const MAINTENANT = new Date('2026-12-23T12:00:00Z')
const message = (m: Partial<LigneMessage>): LigneMessage => ({
  id: 'm', company_id: 'e1', canal: 'email', statut: 'a_valider', erreur: null, entreprise: 'Société', contact: { nom: 'Ada', linkedin_url: null }, ...m,
})
const entreprise = (e: Partial<LigneEntreprise>): LigneEntreprise => ({
  id: 'e1', nom_entreprise: 'Société', ville: 'Libreville', prospection_etape: 'contacte', created_at: '2026-12-22T08:00:00Z', ...e,
})

describe('fenetre', () => {
  it('ne renvoie jamais hors du site : les liens « tout voir » sont internes', () => {
    const cles = ['messages', 'courriers', 'suites', 'publications', 'concours', 'whatsapp'] as const
    for (const cle of cles) expect(fenetre(cle, []).toutVoir?.href ?? '/').toMatch(/^\/(?!\/)/)
    expect(fenetre('publications', []).toutVoir).toBeUndefined()
  })
  it('distingue « rien à faire » d’une lecture impossible', () => {
    expect(fenetre('messages', [])).toMatchObject({ taches: [], indisponible: false })
    expect(fenetre('messages', null)).toMatchObject({ taches: [], indisponible: true })
  })
})

describe('tachesMessages', () => {
  it('met les échecs puis LinkedIn en tête, et relie la fiche et le profil', () => {
    const t = tachesMessages(
      [
        message({ id: 'email' }),
        message({ id: 'li', canal: 'linkedin', contact: { nom: 'Ada', linkedin_url: 'https://www.linkedin.com/in/ada' } }),
        message({ id: 'ko', statut: 'echec', erreur: 'Envoi refusé.' }),
      ],
      true,
    )
    expect(t.map((x) => x.id)).toEqual(['ko', 'li', 'email'])
    expect(t[0]).toMatchObject({ urgent: true, detail: 'Ada · Envoi refusé.' })
    expect(t[1]).toMatchObject({ href: '/admin/entreprise/e1#prospection', externe: { href: 'https://www.linkedin.com/in/ada' } })
    expect(t[2].detail).toContain('partira automatiquement')
  })
  it('dit que l’email attend un clic quand l’envoi automatique est coupé', () => {
    expect(tachesMessages([message({})], false)[0].detail).toContain('attend votre clic')
  })
})

describe('messages à valider', () => {
  it('attendent la validation, même avec l’envoi automatique, jusqu’à ce qu’elle soit donnée', () => {
    const m = message({ validation_requise: true, valide_le: null, erreur: 'Plafond du jour atteint.' })
    expect(tachesMessages([m], true)[0].detail).toBe('Ada · attend votre validation')
    expect(tachesMessages([{ ...m, erreur: null, valide_le: '2026-12-23T09:00:00Z' }], true)[0].detail).toContain('partira automatiquement')
  })
})

describe('tachesRh', () => {
  const rh = (id: string, c: Partial<ContactRh> = {}): ContactRh => ({
    id, company_id: `e-${id}`, entreprise: `Société ${id}`, secteur: null, canal: 'rh_linkedin', etape: 'contacte', nom: 'Ada', fonction: 'DRH', priorite: 'B', linkedin_url: null,
    email_connu: true, email_statut: 'verifie', email_origine: 'service', email_cherche_le: null, poste_statut: 'affiche_actuel', en_poste_depuis: null, desinscrit: false,
    messages: [], autres_messages: [], essai: null, diagnostic: null, ...c,
  })
  const m = { canal: 'email', created_at: '', envoye_le: null, validation_requise: true, valide_le: null }
  const essai = (fin_le: string) => ({ debut_le: '2026-12-01T08:00:00Z', fin_le })
  it('une ligne par contact, le premier cas gagne, triée par cas puis priorité', () => {
    const t = tachesRh(
      [
        rh('preparer'),
        rh('chercher', { email_connu: false, email_statut: 'a_chercher' }),
        rh('introuvable', { email_connu: false, email_statut: 'introuvable' }),
        rh('poste-c', { poste_statut: 'a_confirmer', email_statut: 'introuvable', email_connu: false, priorite: 'C' }),
        rh('poste-a', { poste_statut: 'a_confirmer', priorite: 'A' }),
        rh('en-cours', { essai: essai('2026-12-24T09:00:00Z') }),
        rh('termine', { essai: essai('2026-12-20T09:00:00Z'), poste_statut: 'a_confirmer' }),
      ],
      MAINTENANT,
    )
    expect(t.map((x) => x.id)).toEqual(['rh-termine', 'rh-en-cours', 'rh-poste-a', 'rh-poste-c', 'rh-introuvable', 'rh-chercher', 'rh-preparer'])
    expect(t.map((x) => x.urgent)).toEqual([true, false, false, false, false, false, false])
    expect(t[1]).toMatchObject({ etiquette: 'Essai en cours', detail: expect.stringMatching(/^Fin le 24 déc\..* · Ada$/) })
  })
  it('écarte ce qui est déjà ailleurs, clos ou impossible', () => {
    const t = tachesRh(
      [
        rh('prepare', { messages: [{ ...m, statut: 'a_valider' }] }),
        rh('envoye', { messages: [{ ...m, statut: 'envoye' }] }),
        rh('linkedin', { email_connu: false, email_statut: 'introuvable', messages: [{ ...m, canal: 'linkedin', statut: 'a_valider' }] }),
        rh('desinscrit', { desinscrit: true }),
        rh('parti', { poste_statut: 'parti' }),
        rh('perdu', { etape: 'perdu' }),
        rh('repondu', { etape: 'repondu', essai: essai('2026-12-20T09:00:00Z'), messages: [{ ...m, statut: 'envoye' }] }),
        rh('ancien', { essai: essai('2026-12-10T09:00:00Z'), messages: [{ ...m, statut: 'envoye' }] }),
      ],
      MAINTENANT,
    )
    expect(t).toEqual([])
  })
  it('l’aperçu montre la fenêtre, une ligne par contact', () => {
    const f = fenetresExemple().find((x) => x.cle === 'rh')!
    expect(f).toMatchObject({ titre: 'Prospects RH', par: 'Jade', toutVoir: { href: '/admin/entreprise/prospection?canal=rh' } })
    expect(new Set(f.taches.map((x) => x.titre)).size).toBe(f.taches.length)
  })
})

describe('tachesCourriers', () => {
  it('écarte les courriers déposés, anciens ou d’entreprises closes', () => {
    const t = tachesCourriers(
      [
        entreprise({ id: 'a' }),
        entreprise({ id: 'depose' }),
        entreprise({ id: 'rh', prospection_canal: 'rh_linkedin' }),
        entreprise({ id: 'vieux', created_at: '2026-12-01T08:00:00Z' }),
        entreprise({ id: 'perdu', prospection_etape: 'perdu' }),
      ],
      new Set(['depose']),
      MAINTENANT,
    )
    expect(t.map((x) => x.courrierPour)).toEqual(['a'])
  })
})

describe('tachesSuites', () => {
  const diag = { id: 'd', company_id: 'e1', entreprise: 'Société', origine: 'prospection', reponses: 0 }
  it('ignore le diagnostic d’un prospect encore non publié', () => {
    expect(tachesSuites([entreprise({})], [{ ...diag, statut: 'a_valider' }])).toEqual([])
  })
  it('signale les réponses, les demandes du site et les questionnaires remplis', () => {
    const t = tachesSuites(
      [entreprise({ prospection_etape: 'repondu' })],
      [{ ...diag, statut: 'publie', reponses: 2 }, { ...diag, id: 'site', origine: null, statut: 'demande' }],
    )
    expect(t.map((x) => x.id)).toEqual(['suite-e1', 'diag-site', 'diag-d'])
    expect(t[2]).toMatchObject({ detail: '2 réponses reçues : voir la synthèse', href: '/admin/entreprise/diagnostics/d' })
  })
})

describe('tachesPublications', () => {
  it('trie par date et signale un créneau dépassé', () => {
    const p = { numero: 1, canaux: ['linkedin'], texte: 'Titre\nsuite', statut: 'en_attente' }
    const t = tachesPublications(
      [
        { ...p, id: 'sans', publier_le: null },
        { ...p, id: 'demain', publier_le: '2026-12-24T08:00:00Z' },
        { ...p, id: 'hier', publier_le: '2026-12-22T08:00:00Z' },
      ],
      (id) => `/valider-post?p=${id}`,
      MAINTENANT,
    )
    expect(t.map((x) => [x.id, x.etiquette])).toEqual([['hier', 'En retard'], ['demain', 'À valider'], ['sans', 'À valider']])
    expect(t[0]).toMatchObject({ titre: 'Titre', href: '/valider-post?p=hier' })
  })
})

describe('tachesConcours', () => {
  it('garde demandes, dates limites sous 14 jours et brouillons de Cléo encore ouverts', () => {
    const f = { intitule: 'C', publie: true, statut: 'ouvert', source: 'agent' }
    const t = tachesConcours(
      [
        { ...f, id: 'loin', date_limite: '2027-02-01' },
        { ...f, id: 'proche', date_limite: '2026-12-30' },
        { ...f, id: 'passe', date_limite: '2026-12-22' },
        { ...f, id: 'brouillon', publie: false, date_limite: null },
        { ...f, id: 'brouillon-passe', publie: false, date_limite: '2026-12-01' },
      ],
      [{ id: 'x', nom: 'Candidat', concours: 'C' }],
      '2026-12-23',
    )
    expect(t.map((x) => x.id)).toEqual(['demande-x', 'limite-proche', 'fiche-brouillon'])
    expect(t[1].etiquette).toBe('J-7')
  })
})

describe('tachesWhatsApp', () => {
  const r: LigneRelance = {
    id: 'r', conversation_id: 'c', kind: 'follow_up', status: 'open', due_at: '2026-12-23T09:00:00Z', label: null,
    created_at: '2026-12-22T09:00:00Z', conversation: { name: 'Ada', phone: null, last_inbound_at: null },
  }
  it('montre ce qui est dû, sauf si le client a répondu depuis ou si l’échéance est plus tard', () => {
    const t = tachesWhatsApp(
      [
        r,
        { ...r, id: 'repondu', conversation: { name: 'B', phone: null, last_inbound_at: '2026-12-23T08:00:00Z' } },
        { ...r, id: 'demain', due_at: '2026-12-24T10:00:00Z' },
      ],
      MAINTENANT,
      'Africa/Libreville',
    )
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ titre: 'Ada', etiquette: 'En retard', href: '/messagerie?c=c' })
  })
})
