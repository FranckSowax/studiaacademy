import { describe, expect, it } from 'vitest'
import {
  formuleRetenue,
  FORMULES_AFFICHEES,
  formulesAffichees,
  categorieDe,
  libelleBesoin,
  PRIX_PREPA_ENTRETIEN,
  lecteurVideo,
  prixDemande,
  prixParcours,
  aujourdhuiLibreville,
  cleMois,
  type Concours,
  DemandeSchema,
  FicheAgentSchema,
  joursAvant,
  libelleMois,
  parcoursConseille,
  prochaineEcheance,
  prochainesEcheances,
  ajouterMois,
  echeancesSurMois,
  slugifier,
  statutAffiche,
  trierCalendrier,
  inscriptionSeule,
  NouvelleFicheSchema,
} from './regles'

const AUJ = '2026-12-17'

const base = (over: Partial<Concours> = {}): Concours => ({
  id: over.id ?? 'x',
  slug: 'x',
  famille: 'concours_emploi',
  zone: 'afrique_centrale',
  intitule: 'Concours',
  organisme: 'Org',
  resume: null,
  nationalites: null,
  conditions: null,
  epreuves: null,
  inscription_mode: null,
  date_ouverture: null,
  date_limite: null,
  date_epreuve: null,
  dates_note: null,
  statut: 'prevu',
  frais: null,
  pieces: [],
  pieges: [],
  url_officielle: null,
  fiabilite: 'officiel',
  date_verif: null,
  prepa_titre: null,
  prepa_description: null,
  prepa_prix_fcfa: null,
  priorite: 'P2',
  mis_en_avant: false,
  image_url: null,
  image_type: null,
  prepa_video_url: null,
  ...over,
})

describe('dates', () => {
  it('compte les jours et donne la date de Libreville', () => {
    expect(joursAvant('2027-01-15', AUJ)).toBe(29)
    expect(joursAvant('2026-12-16', AUJ)).toBe(-1)
    expect(aujourdhuiLibreville(new Date('2026-12-17T23:30:00Z'))).toBe('2026-12-18')
  })

  it('libellés de mois', () => {
    expect(libelleMois('2027-01')).toBe('Janvier 2027')
    expect(libelleMois('sans-date')).toMatch(/Toute l/)
  })
})

describe('prochaineEcheance', () => {
  it('prend la première date à venir', () => {
    const c = base({ date_ouverture: '2026-12-01', date_limite: '2027-01-10', date_epreuve: '2027-02-01' })
    expect(prochaineEcheance(c, AUJ)).toEqual({ date: '2027-01-10', quoi: 'cloture', jours: 24 })
    expect(cleMois(c, AUJ)).toBe('2027-01')
  })

  it('aucune date future', () => {
    expect(prochaineEcheance(base({ date_limite: '2026-01-01' }), AUJ).date).toBeNull()
    expect(cleMois(base(), AUJ)).toBe('sans-date')
  })
})

describe('statutAffiche', () => {
  it('une fiche ouverte dont la clôture est passée est montrée close', () => {
    expect(statutAffiche(base({ statut: 'ouvert', date_limite: '2026-12-01' }), AUJ)).toBe('clos')
    expect(statutAffiche(base({ statut: 'ouvert', date_limite: '2027-01-01' }), AUJ)).toBe('ouvert')
  })

  it('une fiche permanente le reste', () => {
    expect(statutAffiche(base({ statut: 'permanent', date_limite: '2020-01-01' }), AUJ)).toBe('permanent')
  })
})

describe('parcoursConseille', () => {
  it('suit le temps restant avant l’épreuve', () => {
    expect(parcoursConseille(base({ date_epreuve: '2027-06-20' }), AUJ)).toBe('standard')
    expect(parcoursConseille(base({ date_epreuve: '2027-02-12' }), AUJ)).toBe('intensif')
    expect(parcoursConseille(base({ date_epreuve: '2027-01-15' }), AUJ)).toBe('commando')
    expect(parcoursConseille(base({ date_epreuve: '2026-12-24' }), AUJ)).toBe('derniere_ligne_droite')
  })

  it('cas sans date, permanent et clos', () => {
    expect(parcoursConseille(base(), AUJ)).toBe('standard')
    expect(parcoursConseille(base({ statut: 'permanent' }), AUJ)).toBe('a_la_carte')
    expect(parcoursConseille(base({ statut: 'clos' }), AUJ)).toBe('session_suivante')
  })
})

describe('durées réelles de la préparation', () => {
  const durees_prepa = { standard: 5, intensif: 3, commando: 2 }
  const tamus = base({ date_limite: '2027-02-05', date_epreuve: '2027-02-14', durees_prepa })

  it('conseille la formule la plus longue qui tient encore, du dernier jour de départ au lendemain', () => {
    expect(parcoursConseille(tamus, '2026-12-30')).toBe('standard')
    expect(parcoursConseille(tamus, '2027-01-11')).toBe('standard')
    expect(parcoursConseille(tamus, '2027-01-12')).toBe('intensif')
    expect(parcoursConseille(tamus, '2027-01-25')).toBe('intensif')
    expect(parcoursConseille(tamus, '2027-01-26')).toBe('commando')
    expect(parcoursConseille(tamus, '2027-02-01')).toBe('commando')
    expect(parcoursConseille(tamus, '2027-02-02')).toBe('derniere_ligne_droite')
  })

  it('garde la grille sans durées annoncées', () => {
    expect(parcoursConseille(base({ ...tamus, durees_prepa: null }), '2026-12-30')).toBe('intensif')
    expect(formulesAffichees(null)).toBe(FORMULES_AFFICHEES)
  })

  it('affiche des délais qui suivent les durées', () => {
    expect(formulesAffichees(durees_prepa).map((f) => f.delai)).toEqual(['5 semaines ou plus', '3 à 4 semaines', 'moins de 3 semaines'])
    expect(formulesAffichees({ standard: 4, intensif: 3, commando: 1 })[1]?.delai).toBe('3 semaines')
  })
})

describe('tri et sélection', () => {
  const liste = [
    base({ id: 'clos', statut: 'clos' }),
    base({ id: 'perm', statut: 'permanent', priorite: 'P0' }),
    base({ id: 'loin', date_limite: '2027-09-30' }),
    base({ id: 'proche', date_limite: '2027-01-13' }),
    base({ id: 'flou', statut: 'a_confirmer' }),
  ]

  it('datées d’abord, puis permanentes, à confirmer, closes', () => {
    expect(trierCalendrier(liste, AUJ).map((c) => c.id)).toEqual(['proche', 'loin', 'perm', 'flou', 'clos'])
  })

  it('les prochaines dates suivent l’ordre du calendrier et ignore les fiches sans date, closes ou mises en avant', () => {
    const fiches = [
      base({ id: 'loin', date_epreuve: '2027-04-07', mis_en_avant: true }),
      base({ id: 'perm', statut: 'permanent' }),
      base({ id: 'passee', date_limite: '2026-12-01' }),
      base({ id: 'ouvre', date_ouverture: '2027-01-18', date_limite: '2027-03-11' }),
      base({ id: 'proche', date_limite: '2027-01-13' }),
      base({ id: 'milieu', date_epreuve: '2027-01-15' }),
    ]
    expect(prochainesEcheances(fiches, AUJ).map((c) => c.id)).toEqual(['proche', 'milieu', 'ouvre'])
  })

  it('la frise montre toutes les étapes des 6 prochains mois, bornes comprises', () => {
    const fiches = [
      base({ id: 'deux', date_ouverture: '2027-01-18', date_limite: '2027-03-11', date_epreuve: '2027-04-07' }),
      base({ id: 'fin', date_limite: '2027-06-17' }),
      base({ id: 'apres', date_limite: '2027-06-18' }),
      base({ id: 'jour', date_limite: AUJ }),
      base({ id: 'close', statut: 'clos', date_epreuve: '2027-01-20' }),
      base({ id: 'perm', statut: 'permanent' }),
    ]
    expect(echeancesSurMois(fiches, AUJ).map((e) => `${e.concours.id} ${e.quoi} ${e.jours}`)).toEqual([
      'jour cloture 0',
      'deux ouverture 32',
      'deux cloture 84',
      'deux epreuve 111',
      'fin cloture 182',
    ])
  })

  it('ajoute des mois sans déborder sur le mois suivant', () => {
    expect(ajouterMois('2026-12-30', 3)).toBe('2027-03-30')
    expect(ajouterMois('2026-11-30', 3)).toBe('2027-02-28')
  })
})

describe('FicheAgentSchema', () => {
  const fiche = {
    ref_agent: 'CC-009',
    famille: 'concours_emploi',
    zone: 'afrique_centrale',
    intitule: 'Concours BEAC – Agents d’Encadrement Supérieur',
    organisme: 'BEAC',
    statut: 'prevu',
    url_officielle: 'https://www.beac.int/recrutement/',
    date_verif: '2026-12-17',
    pieces: ['Casier judiciaire < 3 mois'],
  }

  it('accepte une fiche sourcée et calcule le slug', () => {
    const r = FicheAgentSchema.parse(fiche)
    expect(r.slug).toBe('concours-beac-agents-d-encadrement-superieur')
    expect(r.etapes).toEqual([])
    expect(r.fiabilite).toBe('officiel')
  })

  it('refuse une fiche sans URL officielle, une zone inconnue ou une date mal formée', () => {
    expect(FicheAgentSchema.safeParse({ ...fiche, url_officielle: undefined }).success).toBe(false)
    expect(FicheAgentSchema.safeParse({ ...fiche, zone: 'asie' }).success).toBe(false)
    expect(FicheAgentSchema.safeParse({ ...fiche, date_limite: '15/01/2027' }).success).toBe(false)
  })
})

describe('slugifier et DemandeSchema', () => {
  it('slug sans accents ni ponctuation', () => {
    expect(slugifier('TCF Canada / TEF — Institut français')).toBe('tcf-canada-tef-institut-francais')
  })

  it('valide une demande', () => {
    const ok = DemandeSchema.safeParse({
      concours_id: '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071',
      nom: 'Marie Ndong',
      email: '',
      besoin: 'les_deux',
    })
    expect(ok.success).toBe(true)
    expect(DemandeSchema.safeParse({ concours_id: 'x', nom: 'M', besoin: 'tout' }).success).toBe(false)
  })
})

describe('prix', () => {
  it('applique la grille de Franck sur un prix standard de 50 000', () => {
    expect(prixParcours(50_000, 'standard')).toBe(50_000)
    expect(prixParcours(50_000, 'intensif')).toBe(75_000)
    expect(prixParcours(50_000, 'commando')).toBe(100_000)
    expect(prixParcours(50_000, 'derniere_ligne_droite')).toBe(100_000)
    expect(prixParcours(50_000, 'a_la_carte')).toBe(50_000)
    expect(prixParcours(null, 'commando')).toBeNull()
  })
  it('facture 10 000 l’inscription seule et l’offre avec la préparation', () => {
    expect(prixDemande(50_000, 'commando', 'inscription')).toBe(10_000)
    expect(prixDemande(50_000, 'commando', 'les_deux')).toBe(100_000)
    expect(prixDemande(50_000, 'standard', 'preparation')).toBe(50_000)
  })
})

describe('lecteurVideo', () => {
  it('reconnaît YouTube, Vimeo et un fichier mp4', () => {
    expect(lecteurVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      type: 'youtube',
      src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    })
    expect(lecteurVideo('https://youtu.be/dQw4w9WgXcQ')?.type).toBe('youtube')
    expect(lecteurVideo('https://vimeo.com/123456789')).toEqual({ type: 'vimeo', src: 'https://player.vimeo.com/video/123456789' })
    expect(lecteurVideo('https://x.supabase.co/storage/v1/object/public/v/prepa.mp4')?.type).toBe('fichier')
  })
  it('refuse le http et les autres liens', () => {
    expect(lecteurVideo('http://youtu.be/dQw4w9WgXcQ')).toBeNull()
    expect(lecteurVideo('https://exemple.org/page')).toBeNull()
    expect(lecteurVideo('javascript:alert(1)')).toBeNull()
  })
})

describe('catégories', () => {
  it('range chaque famille dans concours, certification ou recrutement', () => {
    expect(categorieDe('concours_emploi')).toBe('concours')
    expect(categorieDe('test_langue')).toBe('certification')
    expect(categorieDe('recrutement')).toBe('recrutement')
    expect(categorieDe('programme_jeunes_pro')).toBe('recrutement')
    expect(categorieDe('bourse')).toBe('bourse')
    expect(categorieDe('stage')).toBe('stage')
    expect(libelleBesoin('inscription', 'bourse')).toBe('L’aide à la candidature')
  })
  it('facture la préparation à l’entretien au prix unique, quel que soit le temps restant', () => {
    expect(prixDemande(50_000, 'commando', 'preparation', 'recrutement')).toBe(PRIX_PREPA_ENTRETIEN)
    expect(prixDemande(50_000, 'standard', 'les_deux', 'recrutement')).toBe(30_000)
    expect(prixDemande(50_000, 'standard', 'inscription', 'recrutement')).toBe(10_000)
    expect(prixDemande(50_000, 'commando', 'preparation', 'stage')).toBe(PRIX_PREPA_ENTRETIEN)
    expect(prixDemande(50_000, 'commando', 'preparation')).toBe(100_000)
  })
  it('adapte le libellé du besoin', () => {
    expect(libelleBesoin('preparation', 'recrutement')).toBe('La préparation à l’entretien')
    expect(libelleBesoin('preparation', 'stage')).toBe('La préparation à l’entretien')
    expect(libelleBesoin('inscription', 'certification')).toBe('L’aide à l’inscription à l’examen')
  })
})

describe('formule choisie', () => {
  it('garde la formule choisie, sinon prend celle de la grille', () => {
    expect(formuleRetenue('intensif', 'standard')).toBe('intensif')
    expect(formuleRetenue(undefined, 'derniere_ligne_droite')).toBe('commando')
    expect(formuleRetenue(undefined, 'a_la_carte')).toBe('standard')
  })
})

describe('offre de la fiche', () => {
  const saisie = {
    intitule: 'Stage UNOPS à Dakar',
    organisme: 'UNOPS',
    famille: 'stage',
    zone: 'afrique_ouest',
    offre: 'inscription_seule',
    date_limite: '',
    url_officielle: '',
    resume: '',
    conditions: '',
    pieces: 'CV\n\n  Lettre de motivation \n',
  } as const
  it('reconnaît une fiche sans préparation ; une offre absente vaut préparation', () => {
    expect(inscriptionSeule({ offre: 'inscription_seule' })).toBe(true)
    expect(inscriptionSeule({ offre: 'preparation' })).toBe(false)
    expect(inscriptionSeule({})).toBe(false)
  })
  it('accepte une nouvelle fiche et découpe les pièces par ligne', () => {
    expect(NouvelleFicheSchema.parse(saisie)).toMatchObject({
      offre: 'inscription_seule',
      date_limite: null,
      url_officielle: null,
      pieces: ['CV', 'Lettre de motivation'],
    })
  })
  it('refuse une offre inconnue et un lien qui n’est pas http(s)', () => {
    expect(NouvelleFicheSchema.safeParse({ ...saisie, offre: 'autre' }).success).toBe(false)
    expect(NouvelleFicheSchema.safeParse({ ...saisie, url_officielle: 'javascript:alert(1)' }).success).toBe(false)
  })
})
