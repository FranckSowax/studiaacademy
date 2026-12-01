import { beforeEach, describe, expect, it } from 'vitest'
import { enregistrerReponse, lireAvancement } from './collecte'
import type { ReponseValidee } from './reponse'

const DIAG = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const REPONSE = {
  cid: '1762850000000-k3j9x2ab', fonction_norm: 'technicien', departement_id: 'maint', departement_libre: null,
  contenu: { v: 1 }, total_heures: 84, incoherente: false,
} as unknown as ReponseValidee

type Erreur = { code: string }
const base = {
  lignes: [] as Record<string, unknown>[],
  erreurInsertion: null as Erreur | null,
  erreurMaj: null as Erreur | null,
  ecritures: [] as { type: 'insert' | 'update'; valeurs: Record<string, unknown> }[],
  /** Joué après chaque lecture d'une ligne : simule un autre envoi glissé entre lecture et écriture. */
  apresLecture: null as (() => void) | null,
  /** Options passées à chaque `select`, dans l'ordre. */
  selections: [] as ({ count?: string; head?: boolean } | undefined)[],
  /** Sur commande : fait échouer les comptages dont les filtres correspondent. */
  erreurComptage: null as ((filtres: Record<string, unknown>) => boolean) | null,
}
function fauxClient() {
  return {
    from() {
      const filtres: Record<string, unknown> = {}
      let ecriture: { type: 'insert' | 'update'; valeurs: Record<string, unknown> } | null = null
      let comptage = false
      const trouvees = () => base.lignes.filter((l) => Object.entries(filtres).every(([c, v]) => l[c] === v))
      const requete = {
        select: (_colonnes?: string, options?: { count?: string; head?: boolean }) => {
          base.selections.push(options)
          comptage = Boolean(options?.head)
          return requete
        },
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        insert: (v: Record<string, unknown>) => ((ecriture = { type: 'insert', valeurs: v }), requete),
        update: (v: Record<string, unknown>) => ((ecriture = { type: 'update', valeurs: v }), requete),
        maybeSingle: async (): Promise<{ data: Record<string, unknown> | null; error: null }> => {
          const ligne = trouvees()[0]
          const data = ligne ? { ...ligne } : null
          base.apresLecture?.()
          return { data, error: null }
        },
        then: (ok: (r: { data: unknown; count?: number | null; error: Erreur | null }) => unknown) => {
          if (ecriture?.type === 'insert') {
            if (base.erreurInsertion) {
              const erreur = base.erreurInsertion
              base.erreurInsertion = null
              return ok({ data: null, error: erreur })
            }
            base.ecritures.push(ecriture)
            base.lignes.push({ id: `r${base.lignes.length + 1}`, envois: 1, ...ecriture.valeurs })
            return ok({ data: [], error: null })
          }
          if (ecriture?.type === 'update') {
            if (base.erreurMaj) return ok({ data: null, error: base.erreurMaj })
            // Comme en base : seules les lignes qui passent tous les filtres sont touchées et rendues.
            const touchees = trouvees()
            if (touchees.length > 0) base.ecritures.push(ecriture)
            for (const l of touchees) Object.assign(l, ecriture.valeurs)
            return ok({ data: touchees.map((l) => ({ id: l.id })), error: null })
          }
          if (comptage) {
            if (base.erreurComptage?.(filtres)) return ok({ data: null, count: null, error: { code: 'XX000' } })
            return ok({ data: null, count: trouvees().length, error: null })
          }
          return ok({ data: trouvees(), error: null })
        },
      }
      return requete
    },
  }
}
const fauxAdmin = () => fauxClient() as never

beforeEach(() => {
  base.lignes = []
  base.erreurInsertion = null
  base.erreurMaj = null
  base.ecritures = []
  base.apresLecture = null
  base.selections = []
  base.erreurComptage = null
})

describe('enregistrerReponse', () => {
  it('insère une première réponse', async () => {
    expect(await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)).toBe(true)
    expect(base.ecritures).toHaveLength(1)
    expect(base.ecritures[0]).toMatchObject({ type: 'insert', valeurs: { diagnostic_id: DIAG, cid: REPONSE.cid, total_heures: 84 } })
  })
  it('remplace la réponse du même navigateur et de la même fonction', async () => {
    await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)
    expect(await enregistrerReponse(fauxAdmin(), DIAG, { ...REPONSE, total_heures: 120 })).toBe(true)
    expect(base.lignes).toHaveLength(1)
    expect(base.lignes[0]).toMatchObject({ total_heures: 120, envois: 2 })
  })
  it('crée une réponse distincte pour une autre fonction (ordinateur partagé)', async () => {
    await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)
    await enregistrerReponse(fauxAdmin(), DIAG, { ...REPONSE, fonction_norm: 'chef de ligne' })
    expect(base.lignes).toHaveLength(2)
  })
  it('rejoue en mise à jour quand deux envois se croisent', async () => {
    base.lignes.push({ id: 'r1', diagnostic_id: DIAG, cid: REPONSE.cid, fonction_norm: 'technicien', envois: 1 })
    // La lecture ne voit rien (course), l'insertion heurte l'unicité, la seconde lecture trouve la ligne.
    const client = fauxClient()
    let premiere = true
    const from = client.from.bind(client)
    client.from = () => {
      const requete = from()
      if (premiere) {
        premiere = false
        requete.maybeSingle = async () => ({ data: null, error: null })
      }
      return requete
    }
    base.erreurInsertion = { code: '23505' }
    expect(await enregistrerReponse(client as never, DIAG, REPONSE)).toBe(true)
    expect(base.lignes).toHaveLength(1)
    expect(base.lignes[0]).toMatchObject({ envois: 2 })
  })
  it('renvoie faux sur une autre erreur de base', async () => {
    base.erreurInsertion = { code: 'XX000' }
    expect(await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)).toBe(false)
  })
  it('ne perd pas un envoi quand un autre s’est glissé entre la lecture et l’écriture du compteur', async () => {
    base.lignes.push({ id: 'r1', diagnostic_id: DIAG, cid: REPONSE.cid, fonction_norm: 'technicien', envois: 1, total_heures: 10 })
    // Après la première lecture (envois = 1), un envoi concurrent passe le compteur à 2.
    base.apresLecture = () => {
      base.apresLecture = null
      base.lignes[0].envois = 2
    }
    expect(await enregistrerReponse(fauxAdmin(), DIAG, { ...REPONSE, total_heures: 120 })).toBe(true)
    expect(base.lignes[0]).toMatchObject({ envois: 3, total_heures: 120 })
    // Une seule écriture a porté : la première, conditionnée à envois = 1, n'a touché aucune ligne.
    expect(base.ecritures).toHaveLength(1)
  })
  it('ne rejoue qu’une fois : renvoie faux si le compteur bouge encore', async () => {
    base.lignes.push({ id: 'r1', diagnostic_id: DIAG, cid: REPONSE.cid, fonction_norm: 'technicien', envois: 1, total_heures: 10 })
    base.apresLecture = () => {
      base.lignes[0].envois = (base.lignes[0].envois as number) + 1
    }
    expect(await enregistrerReponse(fauxAdmin(), DIAG, { ...REPONSE, total_heures: 120 })).toBe(false)
    expect(base.ecritures).toHaveLength(0)
    expect(base.lignes[0].total_heures).toBe(10)
  })
  it('renvoie faux quand la mise à jour échoue', async () => {
    base.lignes.push({ id: 'r1', diagnostic_id: DIAG, cid: REPONSE.cid, fonction_norm: 'technicien', envois: 1 })
    base.erreurMaj = { code: 'XX000' }
    expect(await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)).toBe(false)
  })
})

describe('lireAvancement', () => {
  const DEPTS = [
    { id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 15 },
    { id: 'prod', label: 'Production', famille: 'production' as const, effectif: 10 },
  ]
  const reponses = (...departements: string[]) =>
    departements.map((departement_id, i) => ({ id: `r${i}`, diagnostic_id: DIAG, departement_id }))

  it('compte les réponses par département et à part les « Autre »', async () => {
    base.lignes = [...reponses('maint', 'maint', 'prod', 'autre', 'inconnu'), { id: 'x', diagnostic_id: 'un-autre', departement_id: 'maint' }]
    expect(await lireAvancement(fauxAdmin(), DIAG, DEPTS)).toEqual({
      total: 5,
      parDepartement: [
        { id: 'maint', label: 'Maintenance', effectif: 15, reponses: 2 },
        { id: 'prod', label: 'Production', effectif: 10, reponses: 1 },
      ],
      autres: 2,
      indisponible: false,
    })
  })
  it('compte en base, sans ramener une seule ligne', async () => {
    base.lignes = reponses('maint', 'prod')
    await lireAvancement(fauxAdmin(), DIAG, DEPTS)
    // Un comptage pour le total, un par département.
    expect(base.selections).toHaveLength(3)
    expect(base.selections.every((o) => o?.count === 'exact' && o.head === true)).toBe(true)
  })
  it('rend des zéros pour un questionnaire sans réponse', async () => {
    const a = await lireAvancement(fauxAdmin(), DIAG, DEPTS)
    expect(a).toMatchObject({ total: 0, autres: 0, indisponible: false })
    expect(a.parDepartement.map((d) => d.reponses)).toEqual([0, 0])
  })
  it('signale un comptage indisponible plutôt qu’un faux zéro', async () => {
    base.lignes = reponses('maint', 'maint', 'prod')
    const attendu = {
      total: 0,
      parDepartement: [
        { id: 'maint', label: 'Maintenance', effectif: 15, reponses: 0 },
        { id: 'prod', label: 'Production', effectif: 10, reponses: 0 },
      ],
      autres: 0,
      indisponible: true,
    }
    // Le total échoue.
    base.erreurComptage = (filtres) => !('departement_id' in filtres)
    expect(await lireAvancement(fauxAdmin(), DIAG, DEPTS)).toEqual(attendu)
    // Un seul département échoue : le tout est indisponible, pas un tableau à moitié juste.
    base.erreurComptage = (filtres) => filtres.departement_id === 'prod'
    expect(await lireAvancement(fauxAdmin(), DIAG, DEPTS)).toEqual(attendu)
  })
})
