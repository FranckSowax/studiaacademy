import { describe, expect, it } from 'vitest'
import { bilanDetaille, lectureTache, partAnnee, heuresParSemaine } from './bilan-detaille'
import { MESSAGES_NIVEAU, PHRASE_NIVEAU_PERMISE, TEXTES_FIXES } from './bilan-messages'
import { etatInitial, tacheVide, type EtatQuestionnaire, type TacheSaisie } from './questionnaire'
import { DESTINATAIRES, DIFFICULTES, FORMATS, FREINS, INTERETS, SOUHAITS, SOURCES } from './referentiels'

const tache = (label: string, valeurs: Partial<TacheSaisie>): TacheSaisie => ({ ...tacheVide(label, label, false), ...valeurs })

/** 84 h (potentiel 80) puis 69 h (potentiel 67) : mêmes tâches que dans questionnaire.test.ts. */
const complet = (): EtatQuestionnaire => ({
  ...etatInitial('1762850000000-k3j9x2ab'),
  dept: 'maint', fonction: 'Technicien', level: 2,
  taches: [
    tache('Suivi du magasin', { custom: true, freq: 'semaine', dur: 'd90', source: ['excel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['alerter'] }),
    tache("Comptes rendus d'intervention", {
      freq: 'jour', dur: 'd22', source: ['oral'], pain: ['rediger', 'ressaisir'], format: 'toujours',
      audience: ['hierarchie', 'equipe'], wish: ['premier_jet'], ideal: '  Un compte rendu prêt à relire  ',
    }),
  ],
})

const minimal = (): EtatQuestionnaire => ({
  ...etatInitial('cid-12345678'), level: 0, taches: [tache('Inventaire', { freq: 'mois', dur: 'd10' })],
})

/** Toutes les chaînes d'une structure, à plat. */
function chaines(v: unknown): string[] {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.flatMap(chaines)
  if (typeof v === 'object' && v !== null) return Object.values(v).flatMap(chaines)
  return []
}

/** Aucune solution nommée : l'effet de surprise est gardé pour l'atelier. */
const SOLUTION = /copilot|chatgpt|gemini|excel|\bIA\b|automati|g[ée]n[ée]r(?!al)|en un clic|macro|formule|intelligence artificielle/i
const sansPhrasePermise = (texte: string) => texte.split(PHRASE_NIVEAU_PERMISE).join('')

describe('conversions', () => {
  it('ramène les heures par an à la semaine, à la demi-heure près', () => {
    expect(heuresParSemaine(153)).toBe(3.5)
    expect(heuresParSemaine(46)).toBe(1)
    expect(heuresParSemaine(58)).toBe(1.5)
    expect(heuresParSemaine(2)).toBe(0)
  })
  it("donne la part d'une année de travail, plafonnée à 100", () => {
    expect(partAnnee(153)).toBe(10)
    expect(partAnnee(1600)).toBe(100)
    expect(partAnnee(5175)).toBe(100)
    expect(partAnnee(2)).toBe(0)
  })
  it('écrit ces repères en clair', () => {
    const [semaine, annee] = bilanDetaille(complet(), {}).represente.reperes
    expect(semaine.valeur).toBe('environ 3,5 h')
    expect(annee.valeur).toBe('10 %')
    const petits = bilanDetaille(minimal(), {}).represente.reperes
    expect(petits[0].valeur).toBe("moins d'une demi-heure")
    expect(petits[1].valeur).toBe('moins de 1 %')
  })
})

describe('en-tête', () => {
  it('reprend le bilan existant et explique le badge', () => {
    const b = bilanDetaille(complet(), {})
    expect(b.entete).toMatchObject({ badge: 'Explorateur', totalHeures: 153, potentielMoyen: 74 })
    expect(b.entete.jours).toBe('environ 19 jours de travail')
    expect(b.entete.explication).toMatch(/premiers essais/)
  })
  it('a une explication par badge', () => {
    const explication = (level: number, taches: TacheSaisie[]) => bilanDetaille({ ...complet(), level, taches }, {}).entete.explication
    const lourde = [tache('Saisie', { freq: 'plusieurs', dur: 'd45' })]
    const vues = [explication(3, lourde), explication(0, lourde), explication(1, minimal().taches), explication(0, minimal().taches)]
    expect(new Set(vues).size).toBe(4)
    expect(vues.every((t) => t.length > 20)).toBe(true)
  })
  it("parle de « moins d'une journée » quand le total est très faible", () => {
    expect(bilanDetaille(minimal(), {}).entete.jours).toBe("moins d'une journée de travail")
  })
})

describe('le temps le plus accessible', () => {
  it('additionne les heures des tâches de potentiel 50 et plus', () => {
    const e = complet()
    expect(bilanDetaille(e, {}).represente.heuresAccessibles).toBe(153)
    const avecFaible = bilanDetaille({ ...e, taches: [...e.taches, ...minimal().taches] }, {})
    expect(avecFaible.entete.totalHeures).toBe(155)
    expect(avecFaible.represente.heuresAccessibles).toBe(153)
    expect(avecFaible.represente.reperes[2].valeur).toBe('153 h par an')
    expect(avecFaible.represente.reperes[2].detail).toMatch(/vos 2 tâches/)
  })
  it('ne chiffre rien quand aucune tâche ne ressort', () => {
    const r = bilanDetaille(minimal(), {}).represente
    expect(r.heuresAccessibles).toBe(0)
    expect(r.reperes[2].valeur).not.toMatch(/\d/)
    expect(r.reperes[2].detail).toMatch(/^Votre tâche ne ressort pas/)
    const deux = { ...minimal(), taches: [tache('A', { freq: 'mois', dur: 'd10' }), tache('B', { freq: 'mois', dur: 'd22' })] }
    expect(bilanDetaille(deux, {}).represente.reperes[2].detail).toMatch(/^Aucune de vos tâches/)
  })
})

describe('cartes des tâches', () => {
  const b = bilanDetaille(complet(), {})
  it('les classe de la plus prometteuse à la moins prometteuse', () => {
    expect(b.taches.map((t) => [t.rang, t.label, t.heures, t.potentiel])).toEqual([
      [1, "Comptes rendus d'intervention", 84, 80],
      [2, 'Suivi du magasin', 69, 67],
    ])
  })
  it('écrit le temps, le rythme et le potentiel en clair', () => {
    expect(b.taches[0]).toMatchObject({
      temps: '84 h par an · environ 11 jours de travail',
      rythme: 'Chaque jour ou chaque poste · 15 à 30 min',
      libellePotentiel: 'Fort potentiel',
    })
  })
  it('reprend les réponses dans des rubriques, le résultat idéal en citation', () => {
    expect(b.taches[0].rubriques).toEqual([
      { titre: 'Pourquoi elle pèse', elements: ['Recopier ou ressaisir', 'Rédiger ou mettre en forme'], citation: false },
      { titre: "D'où vient l'information", elements: ["À l'oral ou de mémoire"], citation: false },
      { titre: 'Forme du résultat', elements: ['Toujours la même'], citation: false },
      { titre: 'Pour qui', elements: ['Mon équipe', 'Ma hiérarchie'], citation: false },
      { titre: 'Ce que vous aimeriez', elements: ["Préparer un premier jet que je n'ai plus qu'à relire"], citation: false },
      { titre: 'Votre résultat idéal', elements: ['« Un compte rendu prêt à relire »'], citation: true },
    ])
  })
  it("n'affiche pas une rubrique sans réponse", () => {
    expect(b.taches[1].rubriques.map((r) => r.titre)).toEqual(['Pourquoi elle pèse', "D'où vient l'information", 'Forme du résultat', 'Ce que vous aimeriez'])
    expect(bilanDetaille(minimal(), {}).taches[0].rubriques).toEqual([])
  })
  it('associe chaque carte à la bonne tâche, même avec deux libellés identiques', () => {
    const e = { ...minimal(), taches: [tache('Saisie', { freq: 'mois', dur: 'd10', ideal: 'A' }), tache('Saisie', { freq: 'jour', dur: 'd45', ideal: 'B' })] }
    const vues = bilanDetaille(e, {}).taches
    expect(vues.map((t) => t.rubriques[0].elements[0])).toEqual(['« B »', '« A »'])
  })
})

describe('notre lecture', () => {
  const lire = (valeurs: Partial<TacheSaisie>) => lectureTache(tache('T', valeurs))
  it('explique un fort potentiel par ses facteurs les plus lourds', () => {
    expect(lire({ freq: 'jour', dur: 'd22', pain: ['rediger', 'ressaisir'], format: 'toujours' })).toBe(
      "Une tâche que vous faites chaque jour, dont le résultat a toujours la même forme et qui vous oblige à recopier : c'est le profil des tâches où l'on regagne le plus de temps.",
    )
  })
  it('ajoute une phrase sur la source et le souhait', () => {
    expect(lire({ freq: 'semaine', dur: 'd90', source: ['excel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['alerter'] })).toBe(
      "Une tâche qui revient chaque semaine, qui vous occupe plus d'une heure à chaque fois et dont le résultat a souvent la même forme : il y a du temps à regagner ici. L'information existe déjà sous forme numérique et vous avez dit ce que vous aimeriez : nous partirons de là.",
    )
  })
  it('dit ce qui sera regardé quand le résultat varie', () => {
    expect(lire({ freq: 'plusieurs', dur: 'd150', pain: ['calculer'], format: 'varie', source: ['excel'] })).toBe(
      'Une tâche que vous faites plusieurs fois par jour, qui vous occupe plus de deux heures à chaque fois et qui passe par des calculs : il y a du temps à regagner ici. Le résultat change à chaque fois : nous regarderons ensemble la partie qui se répète vraiment.',
    )
  })
  it('reste correcte avec le minimum de réponses', () => {
    expect(lire({ freq: 'mois', dur: 'd10' })).toBe('Une tâche qui revient chaque mois : nous verrons ensemble ce qui peut être allégé.')
  })
  it("distingue l'information sur papier, à l'oral, numérique ou mêlée", () => {
    const suite = (source: TacheSaisie['source'], wish: string[] = []) => lire({ freq: 'mois', dur: 'd10', source, wish }).split('allégé. ')[1]
    expect(suite(['papier'])).toBe("L'information est encore sur papier : nous regarderons ce passage de près.")
    expect(suite(['oral'])).toBe("L'information passe encore par l'oral ou la mémoire : nous regarderons ce passage de près.")
    expect(suite(['papier', 'oral'])).toBe("L'information est encore sur papier ou à l'oral : nous regarderons ce passage de près.")
    expect(suite(['mails'])).toBe("L'information existe déjà sous forme numérique : c'est un bon point de départ.")
    expect(suite(['logiciel', 'papier'])).toBe("Une partie seulement de l'information est déjà numérique : nous regarderons d'où vient le reste.")
    expect(suite(['collegues'])).toBeUndefined()
    expect(suite([], ['retrouver'])).toBe('Vous avez dit ce que vous aimeriez : nous partirons de là.')
    expect(suite(['terrain', 'papier'], ['retrouver'])).toBe("L'information est encore sur papier et vous avez dit ce que vous aimeriez : nous partirons de là.")
  })
  it('se compose correctement dans toutes les combinaisons de difficultés', () => {
    for (const a of DIFFICULTES) {
      for (const b of DIFFICULTES) {
        const texte = lire({ freq: 'semaine', dur: 'd22', pain: a.id === b.id ? [a.id] : [a.id, b.id] })
        expect(texte).toMatch(/^Une tâche qui revient chaque semaine(, | et )(qui|qu'il|où) [^:]+ : [^.]+\.$/)
        expect(texte).not.toMatch(/ {2}|,,| ,|et et|undefined|null/)
      }
    }
  })
  it('ne retient jamais plus de trois traits dans la première phrase', () => {
    const texte = lire({ freq: 'jour', dur: 'd150', pain: DIFFICULTES.map((d) => d.id), format: 'toujours' })
    expect(texte.split(' : ')[0].split(/, | et /)).toHaveLength(3)
  })
  it('figure sur chaque carte', () => {
    expect(bilanDetaille(complet(), {}).taches.every((t) => t.lecture.startsWith('Une tâche '))).toBe(true)
  })
})

describe('ce qui revient dans vos tâches', () => {
  it('classe les difficultés par heures des tâches concernées, puis les souhaits par fréquence', () => {
    const e = complet()
    const trois = { ...e, taches: [...e.taches, tache('Relances', { freq: 'semaine', dur: 'd22', pain: ['verifier', 'ressaisir'], wish: ['alerter', 'diffuser'] })] }
    const r = bilanDetaille(trois, {}).recurrences
    expect(r?.difficultes.map((d) => [d.label, d.heures, d.detail])).toEqual([
      ['Recopier ou ressaisir', 101, 'dans 2 tâches'],
      ['Vérifier, corriger', 86, 'dans 2 tâches'],
      ['Rédiger ou mettre en forme', 84, 'dans 1 tâche'],
      ['Rassembler les informations', 69, 'dans 1 tâche'],
    ])
    expect(r?.difficultes[0].part).toBe(59)
    expect(r?.souhaits.map((s) => [s.label, s.detail])).toEqual([
      ['Me prévenir quand quelque chose dérape ou arrive à échéance', 'pour 2 tâches'],
      ["Préparer un premier jet que je n'ai plus qu'à relire", 'pour 1 tâche'],
      ['Transmettre la bonne info aux bonnes personnes', 'pour 1 tâche'],
    ])
  })
  it("s'affiche pour une seule tâche dès qu'une difficulté est cochée, pas sinon", () => {
    expect(bilanDetaille(minimal(), {}).recurrences).toBeNull()
    const avec = { ...minimal(), taches: [tache('Inventaire', { freq: 'mois', dur: 'd10', pain: ['calculer'] })] }
    expect(bilanDetaille(avec, {}).recurrences?.difficultes).toHaveLength(1)
  })
  it("ne s'affiche pas quand deux tâches n'ont ni difficulté ni souhait", () => {
    const e = { ...minimal(), taches: [tache('A', { freq: 'mois', dur: 'd10' }), tache('B', { freq: 'mois', dur: 'd22' })] }
    expect(bilanDetaille(e, {}).recurrences).toBeNull()
  })
})

describe('point de départ, centres d’intérêt et freins', () => {
  it('a un message par niveau, sans jugement', () => {
    const messages = [0, 1, 2, 3].map((level) => bilanDetaille({ ...complet(), level }, {}).depart.message)
    expect(new Set(messages).size).toBe(4)
    expect(messages).toEqual([0, 1, 2, 3].map((n) => MESSAGES_NIVEAU[n]))
    expect(bilanDetaille({ ...complet(), level: null }, {}).depart.message).toBe(MESSAGES_NIVEAU[0])
  })
  it("préfère le libellé sectoriel d'un centre d'intérêt", () => {
    const e = { ...complet(), interests: ['redaction', 'chiffres', 'inconnu'], formatPref: ['Demi-journée'] }
    const c = bilanDetaille(e, { chiffres: 'Mieux lire les chiffres de production' }).compte
    expect(c?.interets).toEqual(['Mieux lire les chiffres de production', 'Rédiger plus vite et mieux'])
    expect(c?.formats).toEqual(['Demi-journée'])
  })
  it('omet la section quand rien n’est renseigné', () => {
    const b = bilanDetaille(complet(), {})
    expect(b.compte).toBeNull()
    expect(b.freins).toEqual([])
  })
  it('répond à chacun des six freins', () => {
    const b = bilanDetaille({ ...complet(), brakes: [...FREINS].reverse() }, {})
    expect(b.freins.map((f) => f.frein)).toEqual([...FREINS])
    expect(new Set(b.freins.map((f) => f.reponse)).size).toBe(6)
    const confidentialite = b.freins.find((f) => f.frein === 'Confidentialité des données')
    expect(confidentialite?.reponse).toMatch(/réponses individuelles restent confidentielles/)
    expect(confidentialite?.reponse).toMatch(/pendant l'atelier/)
  })
})

describe('et maintenant ?', () => {
  it('donne trois étapes, la dernière bâtie sur la première tâche du classement', () => {
    const s = bilanDetaille(complet(), {}).suite
    expect(s.etapes).toHaveLength(3)
    expect(s.etapes[0]).toMatch(/synthèses par département/)
    expect(s.etapes[1]).toMatch(/tâches réelles/)
    expect(s.etapes[2]).toBe(
      "D'ici là, pendant une semaine, notez chaque fois que vous faites « Comptes rendus d'intervention » : combien de temps, et ce qui vous a ralenti.",
    )
    expect(s.question).toBeNull()
  })
  it("annonce que la question libre sera reprise, si elle a été posée", () => {
    expect(bilanDetaille({ ...complet(), question: '  ' }, {}).suite.question).toBeNull()
    expect(bilanDetaille({ ...complet(), question: 'Et nos données ?' }, {}).suite.question).toBe("Votre question sera reprise pendant l'atelier.")
  })
})

describe('aucune solution nommée', () => {
  it('dans aucun texte fixe du bilan', () => {
    expect(TEXTES_FIXES.length).toBeGreaterThan(60)
    for (const texte of TEXTES_FIXES) expect(sansPhrasePermise(texte), texte).not.toMatch(SOLUTION)
  })
  it("ne permet la formule du questionnaire que dans les messages de niveau", () => {
    const ailleurs = TEXTES_FIXES.filter((t) => !Object.values(MESSAGES_NIVEAU).includes(t))
    for (const texte of ailleurs) expect(texte, texte).not.toMatch(/intelligence artificielle/i)
  })
  it('dans aucun bilan produit, quelles que soient les réponses cochées', () => {
    const riches = (level: number): EtatQuestionnaire => ({
      ...complet(), level,
      taches: [
        tache('Pointage', { freq: 'plusieurs', dur: 'd150', source: SOURCES.map((s) => s.id), pain: DIFFICULTES.map((d) => d.id), format: 'toujours', audience: DESTINATAIRES.map((d) => d.id), wish: SOUHAITS.map((s) => s.id), ideal: 'Fini' }),
        tache('Relevés', { freq: 'semaine', dur: 'd45', source: ['papier'], pain: ['diffuser', 'retrouver'], format: 'varie' }),
        tache('Clôture', { freq: 'mois', dur: 'd10', source: ['mails'], format: 'souvent' }),
      ],
      interests: INTERETS.map((i) => i.id), formatPref: [...FORMATS], brakes: [...FREINS], question: 'Une question',
    })
    for (const level of [0, 1, 2, 3]) {
      for (const etat of [riches(level), { ...minimal(), level }]) {
        for (const texte of chaines(bilanDetaille(etat, {}))) expect(sansPhrasePermise(texte), texte).not.toMatch(SOLUTION)
      }
    }
  })
})
