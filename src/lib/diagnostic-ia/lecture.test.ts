import { describe, expect, it } from 'vitest'
import { lireQuestionnairePublic } from './lecture'
import { packGenerique } from './pack-generique'

const CODE = 'k7m2xq9d'
const DEPTS = [{ id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 15 }]

/** Faux client : rend la ligne donnée à toute lecture par code. */
const fauxAdmin = (ligne: Record<string, unknown> | null) => {
  const requete = { select: () => requete, eq: () => requete, maybeSingle: async () => ({ data: ligne, error: null }) }
  return { from: () => requete } as never
}

/** Valeurs qui ne doivent jamais atteindre le navigateur d'un employé. */
const SENTINELLES = ['motcle-sentinelle', 'contact-sentinelle', 'sentinelle@exemple.ga', '+241 00 00 00 99', 'defaut-sentinelle', 'logiciel-sentinelle']
const FICHE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: 'Libreville',
  departements: DEPTS, suite: 'm365', licence_ia: 'copilot_chat', logiciels: 'logiciel-sentinelle',
  contact: { nom: 'contact-sentinelle', email: 'sentinelle@exemple.ga', telephone: '+241 00 00 00 99' },
}
const PACK = packGenerique(DEPTS)
const CATALOGUE = {
  ...PACK,
  taches: PACK.taches.map((t) => ({ ...t, kw: [...t.kw, 'motcle-sentinelle'], pistes: ['alertes', 'recherche'] })),
}
const LIGNE = {
  id: 'diag-1', statut: 'publie', code: CODE, fiche: FICHE, config: CATALOGUE, defauts: ['defaut-sentinelle'],
  demandeur_id: 'utilisateur-1', company_id: 'entreprise-1', modele: 'modele-x', cout: 0.004,
}

describe('lireQuestionnairePublic', () => {
  it('rend le questionnaire d’un code publié', async () => {
    const lu = await lireQuestionnairePublic(fauxAdmin(LIGNE), CODE)
    expect(lu.etat).toBe('ouvert')
    if (lu.etat !== 'ouvert') return
    expect(lu.questionnaire).toMatchObject({
      code: CODE, entreprise: 'Brasserie du Nord', accroche: PACK.accroche, departements: [{ id: 'maint', label: 'Maintenance' }],
    })
    expect(lu.questionnaire.taches).toHaveLength(PACK.taches.length)
    expect(lu.questionnaire.taches[0]).toEqual({ id: PACK.taches[0].id, label: PACK.taches[0].label, d: PACK.taches[0].d })
  })
  it('ne laisse sortir ni mots-clés, ni pistes, ni contact, ni défauts', async () => {
    const lu = await lireQuestionnairePublic(fauxAdmin(LIGNE), CODE)
    expect(lu.etat).toBe('ouvert')
    const envoye = JSON.stringify(lu)
    for (const sentinelle of SENTINELLES) expect(envoye, sentinelle).not.toContain(sentinelle)
    for (const cle of ['"kw"', '"pistes"', '"contact"', '"defauts"', '"email"', '"telephone"', '"effectif"', '"famille"', '"logiciels"', '"demandeur_id"', '"cout"']) {
      expect(envoye, cle).not.toContain(cle)
    }
    // La ligne de départ, elle, contient bien chaque sentinelle : le test ne passe pas à vide.
    for (const sentinelle of SENTINELLES) expect(JSON.stringify(LIGNE)).toContain(sentinelle)
    if (lu.etat !== 'ouvert') return
    expect(Object.keys(lu.questionnaire).sort()).toEqual(['accroche', 'code', 'departements', 'entreprise', 'exemplesFonction', 'interetsLibelles', 'taches'])
    for (const t of lu.questionnaire.taches) expect(Object.keys(t).sort()).toEqual(['d', 'id', 'label'])
    for (const d of lu.questionnaire.departements) expect(Object.keys(d).sort()).toEqual(['id', 'label'])
  })
  it('déclare fermé tout ce qui n’est pas publié, ou publié sans catalogue lisible', async () => {
    for (const statut of ['demande', 'generation', 'a_valider', 'clos', 'refuse']) {
      expect(await lireQuestionnairePublic(fauxAdmin({ ...LIGNE, statut }), CODE)).toEqual({ etat: 'ferme' })
    }
    for (const config of [null, {}, { ...CATALOGUE, taches: [] }]) {
      expect(await lireQuestionnairePublic(fauxAdmin({ ...LIGNE, config }), CODE)).toEqual({ etat: 'ferme' })
    }
  })
  it('déclare introuvable un code que la base ne connaît pas', async () => {
    expect(await lireQuestionnairePublic(fauxAdmin(null), CODE)).toEqual({ etat: 'introuvable' })
  })
  it('traite une fiche de forme inattendue comme un questionnaire fermé, sans exception', async () => {
    for (const fiche of [null, 'texte', {}, { nom: 'X' }, { nom: 'X', departements: 'maint' }, { nom: 'X', departements: [{ id: 'maint' }] }]) {
      const ligne = { statut: 'publie', fiche, config: packGenerique(DEPTS) }
      expect(await lireQuestionnairePublic(fauxAdmin(ligne), CODE)).toEqual({ etat: 'ferme' })
    }
  })
})
