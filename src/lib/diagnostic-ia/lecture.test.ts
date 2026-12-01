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

describe('lireQuestionnairePublic', () => {
  it('traite une fiche de forme inattendue comme un questionnaire fermé, sans exception', async () => {
    for (const fiche of [null, 'texte', {}, { nom: 'X' }, { nom: 'X', departements: 'maint' }, { nom: 'X', departements: [{ id: 'maint' }] }]) {
      const ligne = { statut: 'publie', fiche, config: packGenerique(DEPTS) }
      expect(await lireQuestionnairePublic(fauxAdmin(ligne), CODE)).toEqual({ etat: 'ferme' })
    }
  })
})
