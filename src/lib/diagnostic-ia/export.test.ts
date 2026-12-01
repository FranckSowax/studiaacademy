import { describe, expect, it } from 'vitest'
import type { Catalogue } from './catalogue'
import { exporterCsv, exporterJson, nomFichier } from './export'
import type { Fiche } from './fiche'
import type { TacheValidee } from './reponse'
import { lireReponses, type LigneReponse } from './reponses-lecture'

const FICHE: Fiche = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE: Catalogue = {
  accroche: 'Où part votre temps à la brasserie ?', exemples_fonction: [],
  interets_libelles: { chiffres: 'Mieux lire les chiffres de production' },
  taches: [{ id: 'emails', label: 'Traiter les e-mails', d: ['*'], kw: ['mail', 'message', 'courrier'], pistes: [] }],
}

const tache = (valeurs: Partial<TacheValidee> = {}): TacheValidee => ({
  id: 'emails', label: 'Traiter les e-mails', freq: 'jour', dur: 'd22', source: ['mails', 'excel'], pain: ['rediger'],
  format: 'toujours', audience: ['equipe', 'hierarchie'], wish: ['premier_jet'], ideal: 'Un brouillon prêt', custom: false,
  hours: 84, potential: 71, ...valeurs,
})

function reponse(n: number, contenu: Partial<LigneReponse['contenu']> = {}, ligne: Partial<LigneReponse> = {}): LigneReponse {
  const tasks = contenu.tasks ?? [tache()]
  return {
    id: `r-${n}`, departement_id: 'maint', departement_libre: null,
    contenu: {
      v: 1, dept: 'maint', deptLibre: '', famille: null, fonction: 'Technicien de maintenance', level: 2,
      interests: ['chiffres', 'redaction'], formatPref: ['Demi-journée', 'Journée complète'], brakes: ['Manque de temps'],
      question: 'Quand commence-t-on ?', totalHours: 84, ...contenu, tasks,
    },
    total_heures: tasks.reduce((s, t) => s + t.hours, 0), incoherente: false, envois: 1, recue_le: '2026-12-01T08:15:30.000Z', ...ligne,
  }
}

/** Lignes du fichier sans le BOM, découpées en cellules (les cas testés ici n'ont pas de « ; » dans une cellule). */
const cellules = (csv: string) => csv.slice(1).trimEnd().split('\r\n').map((l) => l.split(';'))

describe('exporterCsv', () => {
  it('commence par le BOM et l’en-tête, en « ; » et CRLF', () => {
    const csv = exporterCsv([reponse(1)], FICHE, CATALOGUE)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.endsWith('\r\n')).toBe(true)
    expect(cellules(csv)[0]).toEqual([
      'Reçue le (UTC)', 'Département', 'Fonction', 'Niveau', 'Tâche', 'Tâche libre', 'Fréquence', 'Durée', 'Heures par an', 'Potentiel',
      'Sources', 'Difficultés', 'Forme', 'Destinataires', 'Souhaits', 'Résultat idéal', 'Intérêts', 'Formats', 'Freins', 'Question',
      'Incohérente', 'Envois',
    ])
  })

  it('écrit des libellés lisibles, les listes jointes par « | »', () => {
    expect(cellules(exporterCsv([reponse(1)], FICHE, CATALOGUE))[1]).toEqual([
      '2026-12-01 08:15', 'Maintenance', 'Technicien de maintenance', 'De temps en temps', 'Traiter les e-mails', 'non',
      'Chaque jour ou chaque poste', '15 à 30 min', '84', '71', 'Des e-mails ou messages | Un fichier tableur', 'Rédiger ou mettre en forme',
      'Toujours la même', 'Mon équipe | Ma hiérarchie', "Préparer un premier jet que je n'ai plus qu'à relire", 'Un brouillon prêt',
      'Mieux lire les chiffres de production | Rédiger plus vite et mieux', 'Demi-journée | Journée complète', 'Manque de temps',
      'Quand commence-t-on ?', 'non', '1',
    ])
  })

  it('écrit une ligne par tâche, la réponse répétée sur chacune', () => {
    const r = reponse(1, { tasks: [tache(), tache({ id: 'custom', label: 'Relever les compteurs', custom: true, hours: 35, potential: 30, format: null })] }, { incoherente: true, envois: 3 })
    const lignes = cellules(exporterCsv([r, reponse(2)], FICHE, CATALOGUE))
    expect(lignes).toHaveLength(4)
    expect(lignes[2].slice(0, 6)).toEqual(['2026-12-01 08:15', 'Maintenance', 'Technicien de maintenance', 'De temps en temps', 'Relever les compteurs', 'oui'])
    expect(lignes[2][12]).toBe('')
    expect(lignes[1].slice(-2)).toEqual(['oui', '3'])
    expect(lignes[2].slice(-2)).toEqual(['oui', '3'])
  })

  it('nomme un département « Autre » par le libellé saisi', () => {
    const r = reponse(1, { dept: 'autre', deptLibre: 'Sécurité du site' }, { departement_id: 'autre', departement_libre: 'securite du site' })
    expect(cellules(exporterCsv([r], FICHE, CATALOGUE))[1][1]).toBe('Autre : Sécurité du site')
  })

  it.each(['=', '+', '-', '@'])('neutralise une cellule qui commence par « %s »', (signe) => {
    const formule = `${signe}HYPERLINK("http://exemple.test")`
    const r = reponse(1, { fonction: formule, question: formule, tasks: [tache({ label: formule, ideal: formule, custom: true })] })
    const csv = exporterCsv([r], FICHE, CATALOGUE)
    // Aucune cellule ne commence par le signe : chacune est précédée d'une apostrophe.
    expect(csv).not.toMatch(new RegExp(`(^|;|\\n)"?\\${signe}HYPERLINK`))
    expect(csv.split(`'${signe}HYPERLINK`)).toHaveLength(5)
  })

  it('protège une cellule qui contient un « ; », un guillemet ou un retour à la ligne', () => {
    const csv = exporterCsv([reponse(1, { question: 'Un; deux "trois"\nquatre' })], FICHE, CATALOGUE)
    expect(csv).toContain(';"Un; deux ""trois""\nquatre";')
  })

  it('reste lisible sur un identifiant qui n’est plus dans les référentiels', () => {
    const r = reponse(1, { interests: ['ancien' as never], tasks: [tache({ source: ['fax' as never], freq: 'annee' as never })] })
    const ligne = cellules(exporterCsv([r], FICHE, CATALOGUE))[1]
    expect(ligne[6]).toBe('annee')
    expect(ligne[10]).toBe('fax')
    expect(ligne[16]).toBe('ancien')
  })
})

describe('exporterJson', () => {
  it('pas de cid dans le JSON : une réponse lue en base est exportée sans identifiant de navigateur', async () => {
    // WHY: le retrait se fait à la lecture ; le test part donc d'une ligne telle que la base la rend, cid compris.
    const enBase = { ...reponse(1), contenu: { ...reponse(1).contenu, cid: 'CIDSECRET-1' } }
    const admin = {
      from: () => {
        const requete = {
          select: () => requete, eq: () => requete, order: () => requete,
          range: async (debut: number) => ({ data: debut === 0 ? [enBase] : [], error: null }),
        }
        return requete
      },
    } as never
    const { reponses } = await lireReponses(admin, 'd-1')
    const json = exporterJson(reponses)
    expect(JSON.parse(json)).toHaveLength(1)
    expect(json).toContain('Technicien de maintenance')
    expect(json).not.toContain('cid')
    expect(json).not.toContain('CIDSECRET')
    expect(exporterCsv(reponses, FICHE, CATALOGUE)).not.toContain('CIDSECRET')
  })

  it('rend les contenus avec la date, l’incohérence et les envois, sans identifiant de navigateur', () => {
    const json = exporterJson([reponse(1), reponse(2, {}, { incoherente: true, envois: 2 })])
    expect(json).not.toContain('cid')
    const lu = JSON.parse(json) as Record<string, unknown>[]
    expect(lu).toHaveLength(2)
    expect(lu[0]).toMatchObject({ recue_le: '2026-12-01T08:15:30.000Z', incoherente: false, envois: 1, fonction: 'Technicien de maintenance', dept: 'maint' })
    expect(lu[1]).toMatchObject({ incoherente: true, envois: 2 })
    expect((lu[0].tasks as unknown[])[0]).toMatchObject({ id: 'emails', hours: 84, potential: 71 })
    expect(Object.keys(lu[0])).not.toContain('id')
  })
})

describe('nomFichier', () => {
  const JOUR = new Date('2026-12-01T10:00:00.000Z')
  it('compose un nom ASCII daté', () => {
    expect(nomFichier('Brasserie du Nord', 'csv', JOUR)).toBe('diagnostic-brasserie-du-nord-2026-12-01.csv')
    expect(nomFichier('  Société Générale d’Énergie & Cie  ', 'json', JOUR)).toBe('diagnostic-societe-generale-d-energie-cie-2026-12-01.json')
  })
  it('écarte tout ce qui pourrait sortir de l’en-tête ou du dossier', () => {
    expect(nomFichier('../../etc/passwd"\r\nX-Injecte: 1', 'csv', JOUR)).toBe('diagnostic-etc-passwd-x-injecte-1-2026-12-01.csv')
    expect(nomFichier('日本', 'csv', JOUR)).toBe('diagnostic-entreprise-2026-12-01.csv')
    expect(nomFichier('a'.repeat(200), 'csv', JOUR)).toHaveLength('diagnostic--2026-12-01.csv'.length + 40)
  })
  it('date le fichier à l’heure de Libreville (UTC+1), pas en UTC', () => {
    // 23 h 30 UTC le 1er décembre : il est déjà 0 h 30 le 2 à Libreville.
    expect(nomFichier('Sobraga', 'csv', new Date('2026-12-01T23:30:00.000Z'))).toBe('diagnostic-sobraga-2026-12-02.csv')
    expect(nomFichier('Sobraga', 'csv', new Date('2026-12-01T22:59:59.000Z'))).toBe('diagnostic-sobraga-2026-12-01.csv')
    expect(nomFichier('Sobraga', 'json', new Date('2026-12-31T23:00:00.000Z'))).toBe('diagnostic-sobraga-2027-01-01.json')
  })
  it('prend la date du jour par défaut', () => {
    expect(nomFichier('Sobraga', 'csv')).toMatch(/^diagnostic-sobraga-\d{4}-\d{2}-\d{2}\.csv$/)
  })
})
