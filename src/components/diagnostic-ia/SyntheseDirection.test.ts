import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { SyntheseDirection as Synthese } from '@/lib/diagnostic-ia/synthese'
import { BarresComptees } from './BarresComptees'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'
import { SuiviDemande } from './SuiviDemande'
import { SyntheseDirection } from './SyntheseDirection'

const SYNTHESE: Synthese = {
  repondants: 26, heuresParAn: 4320, jours: 540, potentielMoyen: 62, tachesFortPotentiel: 9,
  departements: [
    { id: 'maint', label: 'Maintenance', repondants: 12, effectif: 15, heures: 2100 },
    { id: 'autres', label: 'Autres services', repondants: 4, effectif: null, heures: 310 },
  ],
  taches: [{ id: 'emails', label: 'Traiter les e-mails', citations: 14, heures: 1176, potentielMoyen: 58 }],
  difficultes: [{ id: 'ressaisir', label: 'Recopier ou ressaisir', valeur: 1840 }, { id: 'rediger', label: 'Rédiger ou mettre en forme', valeur: 920 }],
  sources: [{ id: 'papier', label: 'Notes papier', valeur: 700 }],
  interets: [{ id: 'redaction', label: 'Rédiger plus vite et mieux', valeur: 12 }, { id: 'referent', label: 'Devenir le relais de mon service', valeur: 1 }],
  formats: [{ id: 'Demi-journée', label: 'Demi-journée', valeur: 9 }],
  freins: [{ id: 'Manque de temps', label: 'Manque de temps', valeur: 7 }],
  niveaux: [{ id: '0', label: 'Jamais essayé', valeur: 10 }],
}

/** Texte de la page, sans balises ; les espaces insécables des nombres deviennent des espaces simples. */
const texte = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/[  ]/g, ' ').replace(/\s+/g, ' ')
const rendre = (synthese: Synthese | null) => renderToStaticMarkup(createElement(SyntheseDirection, { synthese }))

describe('SyntheseDirection', () => {
  it('dit qu’il n’y a pas encore assez de réponses', () => {
    const html = rendre(null)
    expect(texte(html)).toContain('Pas encore assez de réponses pour une synthèse (3 au minimum).')
    expect(html).not.toContain('<table')
  })

  it('affiche le titre, les quatre chiffres clés et la mention finale', () => {
    const t = texte(rendre(SYNTHESE))
    expect(t).toContain('Ce que vos équipes nous ont dit')
    for (const attendu of ['26 Répondants', '4 320 Heures par an', '540 Jours de travail', '62 sur 100 Potentiel moyen']) expect(t).toContain(attendu)
    expect(t).toContain('Synthèse établie sur des réponses anonymes. Les départements de moins de 3 répondants sont regroupés.')
  })

  it('affiche les blocs prévus, dans l’ordre', () => {
    const t = texte(rendre(SYNTHESE))
    const titres = [
      'Les tâches qui pèsent le plus', 'Par département', 'Ce qui coûte le plus', 'D’où vient l’information',
      'Sujets à approfondir', 'Formats préférés', 'Freins',
    ]
    const positions = titres.map((titre) => t.indexOf(titre))
    expect(positions.every((p) => p >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('rend des tableaux accessibles : légende, en-têtes de colonne et de ligne', () => {
    const html = rendre(SYNTHESE)
    expect(html.match(/<caption/g)).toHaveLength(2)
    expect(html).toContain('<th scope="col"')
    expect(html).toContain('<th scope="row"')
    expect(texte(html)).toContain('Traiter les e-mails 14 1 176')
    expect(texte(html)).toContain('Maintenance 12 15 2 100')
    // Un effectif inconnu est dit en toutes lettres aux lecteurs d'écran.
    expect(texte(html)).toContain('Autres services 4 — non renseigné 310')
  })
})

describe('SuiviDemande — synthèse à la clôture seulement', () => {
  const diagnostic = (statut: Diagnostic['statut']): Diagnostic => ({
    id: '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071', company_id: 'c-1', demandeur_id: 'u-1', statut, code: 'ABCDEFGH',
    fiche: {
      nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
      departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
      suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
      contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
    },
    config: null, defauts: [], origine_config: null, modele: null, cout: null, erreur: null, motif_refus: null, genere_le: null,
    created_at: '2026-12-01T08:00:00.000Z', updated_at: '2026-12-01T08:00:00.000Z',
  })
  const avancement = { total: 12, parDepartement: [{ id: 'maint', label: 'Maintenance', effectif: 15, reponses: 12 }], autres: 0, indisponible: false }
  const suivi = (statut: Diagnostic['statut'], synthese: Synthese | null, syntheseIndisponible = false) =>
    texte(renderToStaticMarkup(createElement(SuiviDemande, {
      diagnostic: diagnostic(statut),
      partage: { lien: 'https://www.studia.academy/d/ABCDEFGH', avancement, synthese, syntheseIndisponible },
    })))
  const ENCART =
    'La synthèse de vos équipes sera disponible à la clôture du questionnaire. En attendant, suivez le nombre de réponses par département ci-dessus.'

  it('questionnaire publié : l’encart d’attente, jamais la synthèse — même si une synthèse est fournie', () => {
    for (const synthese of [null, SYNTHESE]) {
      const t = suivi('publie', synthese)
      expect(t).toContain(ENCART)
      expect(t).not.toContain('Ce que vos équipes nous ont dit')
      expect(t).not.toContain('Pas encore assez de réponses')
      expect(t).not.toContain('Heures par an')
    }
    expect(suivi('publie', null, true)).toContain(ENCART)
  })

  it('questionnaire clos : la synthèse, le manque de réponses ou l’indisponibilité', () => {
    expect(suivi('clos', SYNTHESE)).toContain('Ce que vos équipes nous ont dit')
    expect(suivi('clos', SYNTHESE)).not.toContain(ENCART)
    expect(suivi('clos', null)).toContain('Pas encore assez de réponses pour une synthèse (3 au minimum).')
    expect(suivi('clos', null, true)).toContain('La synthèse est momentanément indisponible.')
  })
})

describe('BarresComptees', () => {
  const barres = (lignes: Synthese['difficultes'], unite: 'heures' | 'personnes') =>
    renderToStaticMarkup(createElement(BarresComptees, { titre: 'Ce qui coûte le plus', lignes, unite }))

  it('écrit le libellé et la valeur de chaque barre : rien ne repose sur la seule couleur', () => {
    const html = barres(SYNTHESE.difficultes, 'heures')
    expect(html).toContain('<ul')
    expect(html.match(/<li/g)).toHaveLength(2)
    expect(texte(html)).toContain('Recopier ou ressaisir 1 840 h par an')
    expect(texte(html)).toContain('Rédiger ou mettre en forme 920 h par an')
    // La barre elle-même est décorative : proportionnelle à la plus forte valeur.
    expect(html).toContain('width:100%')
    expect(html).toContain('width:50%')
    expect(html).toContain('aria-hidden="true"')
  })

  it('accorde les personnes', () => {
    const t = texte(barres(SYNTHESE.interets, 'personnes'))
    expect(t).toContain('Rédiger plus vite et mieux 12 personnes')
    expect(t).toContain('Devenir le relais de mon service 1 personne ')
  })

  it('le dit quand il n’y a rien à montrer', () => {
    const html = barres([], 'heures')
    expect(texte(html)).toContain('Aucune réponse sur ce point.')
    expect(html).not.toContain('<ul')
  })
})
