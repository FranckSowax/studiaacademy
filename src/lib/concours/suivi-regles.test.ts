import { describe, expect, it } from 'vitest'
import { guideHtml } from './suivi-guide'
import { dossierComplet, etapeDossier, heureEnvoi, messagesDus, refusPiece, type EtatDossier, type PieceDossier } from './suivi-regles'

const piece = (p: Partial<PieceDossier> = {}): PieceDossier => ({ id: 'p1', rang: 1, intitule: 'Acte de naissance', statut: 'a_fournir', nom_fichier: null, commentaire: null, revue_le: null, ...p })
const dossier = (d: Partial<EtatDossier> = {}, concours: Partial<EtatDossier['concours']> = {}): EtatDossier => ({
  jeton: 'j'.repeat(32),
  created_at: '2027-01-04T09:00:00Z',
  conditions_lues_le: null,
  conditions_avis: 'a_verifier',
  conditions_note: null,
  conditions_revue_le: null,
  mode_inscription: null,
  rdv_souhait: null,
  rdv_le: null,
  inscrit_le: null,
  date_epreuve_perso: null,
  resultat: null,
  clos_le: null,
  dates_annoncees: { limite: '2027-03-11', epreuve: '2027-04-07', resultats: null },
  messages_stop: false,
  pieces: [piece()],
  nom: 'Awa Exemple',
  arrete: false,
  concours: { intitule: 'SESAME', date_ouverture: null, date_limite: '2027-03-11', date_epreuve: '2027-04-07', date_resultats: null, url_officielle: 'https://exemple.test', ...concours },
  ...d,
})
const dus = (d: EtatDossier, aujourdHui: string, traitees: string[] = ['bienvenue'], dernierEnvoi: string | null = null) =>
  messagesDus(d, { aujourdHui, traitees: new Set(traitees), dernierEnvoi, siteUrl: 'https://s.test', adresse: 'Libreville' })
const cles = (...a: Parameters<typeof dus>) => dus(...a).map((m) => m.cle)
const complet = { conditions_avis: 'ok' as const, conditions_lues_le: 'x', pieces: [piece({ statut: 'validee' })] }
const inscrit = { ...complet, inscrit_le: '2027-03-01T10:00:00Z' }
const FAITS = ['bienvenue', 'pret', 'inscrit']

describe('étapes', () => {
  it('suit le dossier jusqu’au résultat', () => {
    expect(etapeDossier(dossier(), '2027-01-05')).toBe('dossier')
    expect(etapeDossier(dossier(complet), '2027-01-05')).toBe('inscription')
    expect(etapeDossier(dossier(inscrit), '2027-04-07')).toBe('epreuve')
    expect(etapeDossier(dossier(inscrit), '2027-04-08')).toBe('resultats')
    expect(etapeDossier(dossier({ ...inscrit, resultat: 'admis' }), '2027-04-08')).toBe('termine')
  })
  it('une pièce reçue ne suffit pas : l’équipe doit la valider', () => {
    expect(dossierComplet({ conditions_avis: 'ok', pieces: [piece({ statut: 'recue' })] })).toBe(false)
    expect(dossierComplet({ conditions_avis: 'ok', pieces: [piece({ statut: 'validee' }), piece({ statut: 'sans_objet' })] })).toBe(true)
  })
  it('garde la date de sa session quand la fiche passe à la suivante', () => {
    const d = dossier(inscrit, { date_epreuve: '2028-04-05' })
    expect(etapeDossier(d, '2027-06-01')).toBe('resultats')
    expect(cles(d, '2027-06-01', FAITS)).toEqual([])
  })
})

describe('messagesDus', () => {
  it('commence par la bienvenue, seule, avec le lien et la date limite', () => {
    const m = dus(dossier(), '2027-03-10', [])
    expect(m.map((x) => x.cle)).toEqual(['bienvenue'])
    expect(m[0].texte).toContain(`https://s.test/concours/suivi/${'j'.repeat(32)}`)
    expect(m[0].texte).toContain('11 mars 2027')
  })
  it('rappelle la date limite par paliers, une fois chacun, et nomme les pièces manquantes', () => {
    expect(cles(dossier(), '2027-02-10', ['bienvenue', 'relance-1'])).toEqual(['limite-2027-03-11-30'])
    expect(cles(dossier(), '2027-03-04')).toEqual(['limite-2027-03-11-7'])
    expect(cles(dossier(), '2027-03-05')).toEqual(['limite-2027-03-11-7'])
    expect(cles(dossier(), '2027-03-05', ['bienvenue', 'limite-2027-03-11-7'])).toEqual([])
    expect(dus(dossier(), '2027-03-10')[0].texte).toContain('demain, 11 mars 2027')
    expect(dus(dossier(), '2027-03-10')[0].texte).toContain('Acte de naissance')
    expect(cles(dossier(), '2027-03-12', ['bienvenue'])).toEqual([])
  })
  it('n’ajoute pas de rappel le jour d’un autre message, sauf la veille et le jour même', () => {
    expect(cles(dossier(), '2027-03-04', ['bienvenue'], '2027-03-04')).toEqual([])
    expect(cles(dossier(), '2027-03-10', ['bienvenue'], '2027-03-10')).toEqual(['limite-2027-03-11-1'])
  })
  it('relance chaque semaine, trois fois au plus, quand la date limite est loin', () => {
    expect(cles(dossier(), '2027-01-10')).toEqual([])
    expect(cles(dossier(), '2027-01-11')).toEqual(['relance-1'])
    expect(cles(dossier(), '2027-01-26')).toEqual(['relance-3'])
    expect(cles(dossier(), '2027-02-01')).toEqual([])
  })
  it('demande de refaire une pièce, avec le motif, et à nouveau après une autre relecture', () => {
    const d = dossier({ pieces: [piece({ statut: 'a_refaire', commentaire: 'photo floue', revue_le: '2027-01-05T10:00:00Z' })] })
    const [m] = dus(d, '2027-01-05')
    expect(m.texte).toContain('Acte de naissance : photo floue')
    expect(cles(d, '2027-01-05', ['bienvenue', m.cle])).toEqual([])
    d.pieces[0].revue_le = '2027-01-07T10:00:00Z'
    expect(cles(d, '2027-01-07', ['bienvenue', m.cle])).toHaveLength(1)
  })
  it('annonce le dossier complet puis cesse les rappels de clôture après l’inscription', () => {
    expect(cles(dossier(complet), '2027-01-05')).toEqual(['pret'])
    expect(cles(dossier(inscrit), '2027-03-10', ['bienvenue', 'pret'])).toEqual(['inscrit'])
  })
  it('un point sur les conditions suspend le reste', () => {
    const d = dossier({ conditions_avis: 'non_remplies', conditions_note: 'Âge limite dépassé', conditions_revue_le: 'r' })
    expect(cles(d, '2027-03-10')).toEqual(['conditions-r'])
  })
  it('confirme le rendez-vous et le rappelle la veille', () => {
    const d = dossier({ ...complet, rdv_le: '2027-01-12T09:00:00Z' })
    const c = cles(d, '2027-01-08', ['bienvenue', 'pret'])
    expect(c).toEqual(['rdv-2027-01-12T09:00:00.000Z'])
    expect(dus(d, '2027-01-08', ['bienvenue', 'pret'])[0].texte).toMatch(/mardi 12 janvier 2027.*10:00/)
    expect(cles(d, '2027-01-11', ['bienvenue', 'pret', ...c])).toEqual(['rdv-rappel-2027-01-12T09:00:00.000Z'])
  })
  it('prévient quand une date change ou se précise', () => {
    expect(cles(dossier({}, { date_limite: '2027-03-20' }), '2027-01-05')).toEqual(['dates-2027-03-20--'])
    expect(cles(dossier(inscrit, { date_resultats: '2027-05-10' }), '2027-03-05', FAITS)).toEqual(['dates---2027-05-10'])
  })
  it('accompagne l’épreuve puis les résultats', () => {
    const d = dossier({ ...inscrit, dates_annoncees: { limite: null, epreuve: '2027-04-07', resultats: '2027-05-10' } }, { date_resultats: '2027-05-10' })
    expect(cles(d, '2027-03-25', FAITS)).toEqual(['epreuve-2027-04-07-14'])
    expect(cles(d, '2027-04-06', FAITS)).toEqual(['epreuve-2027-04-07-1'])
    expect(cles(d, '2027-04-08', FAITS)).toEqual(['apres-2027-04-07'])
    expect(cles(d, '2027-05-10', FAITS)).toEqual(['resultats-2027-05-10'])
    expect(cles(d, '2027-05-20', FAITS)).toEqual([])
    expect(cles(dossier({ ...inscrit, resultat: 'admis', clos_le: 'x' }), '2027-05-11', FAITS)).toEqual(['resultat-admis'])
  })
  it('utilise la date propre au candidat pour un test sans date commune', () => {
    const d = dossier({ ...inscrit, date_epreuve_perso: '2027-02-10', dates_annoncees: null }, { date_epreuve: null, date_limite: null })
    expect(cles(d, '2027-02-09', FAITS)).toEqual(['epreuve-2027-02-10-1'])
  })
  it('se tait quand le candidat l’a demandé, abandonne ou est remboursé', () => {
    expect(cles(dossier({ messages_stop: true }), '2027-03-10', [])).toEqual([])
    expect(cles(dossier({ arrete: true }), '2027-03-10', [])).toEqual([])
    expect(cles(dossier({ clos_le: 'x' }), '2027-03-10', [])).toEqual([])
  })
})

describe('envois et fichiers', () => {
  it('n’envoie seul qu’entre 8 h et 19 h à Libreville', () => {
    expect(heureEnvoi(new Date('2027-01-05T06:59:00Z'))).toBe(false)
    expect(heureEnvoi(new Date('2027-01-05T07:00:00Z'))).toBe(true)
    expect(heureEnvoi(new Date('2027-01-05T18:00:00Z'))).toBe(false)
  })
  it('refuse les formats et tailles hors limites', () => {
    expect(refusPiece('cni.jpg', 1000)).toBeNull()
    expect(refusPiece('cni.exe', 1000)).toMatch(/Format/)
    expect(refusPiece('cni.pdf', 11 * 1024 * 1024)).toMatch(/10 Mo/)
  })
})

describe('guideHtml', () => {
  const c = {
    id: 'c', ref_agent: null, slug: 's', organisme: 'O', dates_note: null, nationalites: null, conditions: null, frais: null, inscription_mode: null,
    pieces: [], etapes: ['Créer son compte'], pieges: [], ...dossier().concours,
  }
  it('échappe les textes et n’accepte qu’un lien http', () => {
    const html = guideHtml({ nom: '<script>x</script>', pieces: [piece() as never], concours: { ...c, url_officielle: 'javascript:alert(1)' } }, 'https://s.test/d')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('Créer son compte')
    expect(html).toContain('11 mars 2027')
  })
})
