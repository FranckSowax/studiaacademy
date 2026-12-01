import { describe, expect, it } from 'vitest'
import type { Catalogue } from './catalogue'
import { packGenerique } from './pack-generique'
import { construireEnvoi, etatInitial, tacheVide, type EtatQuestionnaire } from './questionnaire'
import { lireReponse, rattacherTacheLibre } from './reponse'

const DEPTS = [{ id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 15 }]
const CATALOGUE = packGenerique(DEPTS)
const TACHE = {
  id: 'maint_interventions', label: '', freq: 'jour', dur: 'd22',
  source: ['oral', 'terrain'], pain: ['rediger', 'ressaisir'], format: 'toujours',
  audience: ['hierarchie'], wish: ['premier_jet'], ideal: 'Dicter et avoir le rapport prêt',
}
const BRUT = {
  v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: ' Technicien de  Maintenance ', level: 2,
  tasks: [TACHE], interests: ['organisation'], formatPref: ['Séances courtes de 2 h'], brakes: ['Manque de temps'],
  question: 'Les données restent-elles chez nous ?',
}

describe('rattacherTacheLibre', () => {
  it('trouve la tâche la plus proche par mots-clés', () => {
    expect(rattacherTacheLibre('Les dépannages et interventions curatives', CATALOGUE)).toBe('maint_interventions')
  })
  it('renvoie « custom » quand rien ne correspond', () => {
    expect(rattacherTacheLibre('Arroser les plantes du hall', CATALOGUE)).toBe('custom')
  })
  it('ne compte un mot-clé qu’en début de mot : « plan » ne rattache pas « plantes »', () => {
    const avecPlan: Catalogue = {
      ...CATALOGUE,
      taches: [...CATALOGUE.taches, { id: 'qual_actions', label: "Suivi des plans d'actions", d: ['maint'], kw: ['plan', 'action', 'suivi'], pistes: ['alertes'] }],
    }
    expect(rattacherTacheLibre('Arroser les plantes du hall', avecPlan)).toBe('custom')
    expect(rattacherTacheLibre('Mettre à jour les plans d’actions', avecPlan)).toBe('qual_actions')
    // Un mot-clé au milieu d'un mot ne compte pas non plus.
    expect(rattacherTacheLibre('Les contreplans du trimestre', avecPlan)).toBe('custom')
  })
  it('exige l’expression entière pour un mot-clé de plusieurs mots', () => {
    expect(rattacherTacheLibre('Rédiger les comptes rendus du lundi', CATALOGUE)).toBe('custom')
    expect(rattacherTacheLibre('Rédiger le compte rendu du lundi', CATALOGUE)).toBe('reunions')
  })
})

describe('aller-retour navigateur → serveur', () => {
  const CID = '1762850000000-k3j9x2ab'
  const base = (): EtatQuestionnaire => ({ ...etatInitial(CID), etape: 'bilan', dept: 'maint', fonction: 'Technicien', level: 0 })
  const detaillee = (id: string, label: string, custom: boolean) => ({ ...tacheVide(id, label, custom), freq: 'jour' as const, dur: 'd22' as const })
  /** Ce que le serveur reçoit : le corps construit par le navigateur, passé par le réseau. */
  const recu = (e: EtatQuestionnaire) => lireReponse(JSON.parse(JSON.stringify(construireEnvoi(e))), CATALOGUE, DEPTS)

  it('accepte une tâche du catalogue sans forme, sans source ni difficulté, champs facultatifs vides', () => {
    const lu = recu({ ...base(), taches: [detaillee('maint_interventions', "Comptes rendus d'intervention", false)] })
    expect(lu).toMatchObject({ ok: true })
    expect(lu.ok && lu.reponse.contenu).toMatchObject({ deptLibre: '', famille: null, question: '', interests: [], formatPref: [], brakes: [] })
    expect(lu.ok && lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'maint_interventions', format: null, ideal: '', custom: false, hours: 84 })
  })
  it('accepte une tâche libre, seule ou à côté d’une tâche du catalogue', () => {
    const libre = detaillee('libre-1762850000001', 'Arroser les plantes du hall', true)
    expect(recu({ ...base(), taches: [libre] })).toMatchObject({ ok: true })
    const lu = recu({ ...base(), taches: [detaillee('emails', 'E-mails', false), libre, detaillee('libre-1762850000002', 'Nourrir les poissons', true)] })
    expect(lu).toMatchObject({ ok: true })
    expect(lu.ok && lu.reponse.contenu.tasks.map((t) => [t.id, t.custom])).toEqual([['emails', false], ['custom', true], ['custom', true]])
  })
  it('accepte le département « Autre » sans famille de métier', () => {
    const lu = recu({ ...base(), dept: 'autre', deptLibre: ' Traitement des eaux ', famille: null, taches: [detaillee('emails', 'E-mails', false)] })
    expect(lu).toMatchObject({ ok: true })
    expect(lu.ok && lu.reponse).toMatchObject({ departement_id: 'autre', departement_libre: 'traitement des eaux' })
    expect(lu.ok && lu.reponse.contenu.famille).toBeNull()
  })
  it('accepte une réponse entièrement remplie, espaces de saisie compris', () => {
    const pleine = {
      ...detaillee('reunions', 'Réunions', false),
      source: ['oral' as const, 'mails' as const], pain: ['rediger' as const], format: 'varie' as const,
      audience: ['equipe'], wish: ['premier_jet', 'diffuser'], ideal: '  Avoir le compte rendu prêt  ',
    }
    const lu = recu({
      ...base(), fonction: '  Chef de ligne ', level: 3, taches: [pleine],
      interests: ['organisation', 'referent'], formatPref: ['Demi-journée'], brakes: ['Manque de temps'], question: '  Et la confidentialité ?  ',
    })
    expect(lu).toMatchObject({ ok: true })
    expect(lu.ok && lu.reponse.fonction_norm).toBe('chef de ligne')
    expect(lu.ok && lu.reponse.contenu.question).toBe('Et la confidentialité ?')
  })
})

describe('lireReponse', () => {
  it('recalcule heures, potentiel et total, sans croire le navigateur', () => {
    const lu = lireReponse({ ...BRUT, tasks: [{ ...TACHE, hours: 9999, potential: 1 }], totalHours: 9999 }, CATALOGUE, DEPTS)
    expect(lu.ok).toBe(true)
    if (!lu.ok) return
    expect(lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'maint_interventions', label: "Comptes rendus d'intervention", custom: false, hours: 84, potential: 80 })
    expect(lu.reponse.total_heures).toBe(84)
    expect(lu.reponse.incoherente).toBe(false)
    expect(lu.reponse.fonction_norm).toBe('technicien de maintenance')
    expect(lu.reponse.departement_id).toBe('maint')
    expect(lu.reponse.contenu.fonction).toBe('Technicien de  Maintenance')
  })
  it('rattache une tâche libre et garde les mots de l’employé', () => {
    const libre = { ...TACHE, id: 'libre', label: 'Dépannages et interventions curatives' }
    const lu = lireReponse({ ...BRUT, tasks: [libre] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'maint_interventions', label: 'Dépannages et interventions curatives', custom: true })
  })
  it('garde « custom » pour une tâche libre qui se rattacherait à une tâche déjà cochée', () => {
    const libre = { ...TACHE, id: 'libre', label: 'Dépannages et interventions curatives' }
    for (const tasks of [[TACHE, libre], [libre, TACHE]]) {
      const lu = lireReponse({ ...BRUT, tasks }, CATALOGUE, DEPTS)
      expect(lu.ok).toBe(true)
      if (!lu.ok) return
      const ids = lu.reponse.contenu.tasks.map((t) => t.id)
      expect([...ids].sort()).toEqual(['custom', 'maint_interventions'])
      const rattachee = lu.reponse.contenu.tasks.find((t) => t.custom)!
      expect(rattachee).toMatchObject({ id: 'custom', label: 'Dépannages et interventions curatives' })
      expect(lu.reponse.contenu.tasks.find((t) => !t.custom)!.id).toBe('maint_interventions')
    }
  })
  it('ne rattache qu’une seule tâche libre à une même tâche du catalogue', () => {
    const premiere = { ...TACHE, id: 'libre', label: 'Dépannages et interventions curatives' }
    const seconde = { ...TACHE, id: 'libre', label: 'Interventions de nuit' }
    const lu = lireReponse({ ...BRUT, tasks: [premiere, seconde] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.contenu.tasks.map((t) => t.id)).toEqual(['maint_interventions', 'custom'])
    expect(lu.ok && lu.reponse.contenu.tasks.map((t) => t.label)).toEqual(['Dépannages et interventions curatives', 'Interventions de nuit'])
  })
  it('laisse plusieurs tâches libres sans rattachement porter « custom »', () => {
    const a = { ...TACHE, id: 'libre', label: 'Arroser les plantes du hall' }
    const b = { ...TACHE, id: 'libre', label: 'Nourrir les poissons' }
    const lu = lireReponse({ ...BRUT, tasks: [a, b] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.contenu.tasks.map((t) => t.id)).toEqual(['custom', 'custom'])
  })
  it('traite un identifiant inconnu comme une tâche libre, et exige alors un libellé', () => {
    expect(lireReponse({ ...BRUT, tasks: [{ ...TACHE, id: 'inventee', label: '' }] }, CATALOGUE, DEPTS).ok).toBe(false)
    const lu = lireReponse({ ...BRUT, tasks: [{ ...TACHE, id: 'inventee', label: 'Arroser les plantes' }] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'custom', custom: true })
  })
  it('marque incohérente une réponse au-delà de 1 600 heures', () => {
    const lourde = { ...TACHE, freq: 'plusieurs', dur: 'd150' }
    const lu = lireReponse({ ...BRUT, tasks: [lourde] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.total_heures).toBe(1725)
    expect(lu.ok && lu.reponse.incoherente).toBe(true)
  })
  it('accepte « Autre » avec un libellé libre normalisé', () => {
    const lu = lireReponse({ ...BRUT, dept: 'autre', deptLibre: '  Traitement des  EAUX ', famille: 'production' }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.departement_id).toBe('autre')
    expect(lu.ok && lu.reponse.departement_libre).toBe('traitement des eaux')
    expect(lireReponse({ ...BRUT, dept: 'autre', deptLibre: '' }, CATALOGUE, DEPTS).ok).toBe(false)
  })
  it('refuse un département inconnu, deux fois la même tâche, plus de 3 tâches, aucun détail', () => {
    expect(lireReponse({ ...BRUT, dept: 'compta' }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [TACHE, TACHE] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [TACHE, TACHE, TACHE, TACHE] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [{ ...TACHE, freq: 'parfois' }] }, CATALOGUE, DEPTS).ok).toBe(false)
  })
  it('refuse un identifiant de navigateur malformé et plus de 2 souhaits', () => {
    expect(lireReponse({ ...BRUT, cid: 'x' }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [{ ...TACHE, wish: ['premier_jet', 'calculs', 'alerter'] }] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse(null, CATALOGUE, DEPTS).ok).toBe(false)
  })
  it('ne garde aucun champ inconnu', () => {
    const lu = lireReponse({ ...BRUT, nom: 'Awa Ndong', email: 'awa@exemple.ga' }, CATALOGUE, DEPTS)
    expect(lu.ok && Object.keys(lu.reponse.contenu)).not.toContain('nom')
    expect(lu.ok && Object.keys(lu.reponse.contenu)).not.toContain('email')
  })
})
