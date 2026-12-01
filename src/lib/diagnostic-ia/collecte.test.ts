import { beforeEach, describe, expect, it } from 'vitest'
import { calculerAvancement, enregistrerReponse } from './collecte'
import type { ReponseValidee } from './reponse'

const DIAG = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const REPONSE = {
  cid: '1762850000000-k3j9x2ab', fonction_norm: 'technicien', departement_id: 'maint', departement_libre: null,
  contenu: { v: 1 }, total_heures: 84, incoherente: false,
} as unknown as ReponseValidee

const base = {
  lignes: [] as Record<string, unknown>[],
  erreurInsertion: null as { code: string } | null,
  ecritures: [] as { type: 'insert' | 'update'; valeurs: Record<string, unknown> }[],
}
function fauxClient() {
  return {
    from() {
      const filtres: Record<string, unknown> = {}
      let ecriture: { type: 'insert' | 'update'; valeurs: Record<string, unknown> } | null = null
      const trouvees = () => base.lignes.filter((l) => Object.entries(filtres).every(([c, v]) => l[c] === v))
      const requete = {
        select: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        insert: (v: Record<string, unknown>) => ((ecriture = { type: 'insert', valeurs: v }), requete),
        update: (v: Record<string, unknown>) => ((ecriture = { type: 'update', valeurs: v }), requete),
        maybeSingle: async (): Promise<{ data: Record<string, unknown> | null; error: null }> => ({ data: trouvees()[0] ?? null, error: null }),
        then: (ok: (r: { data: unknown; error: { code: string } | null }) => unknown) => {
          if (ecriture?.type === 'insert') {
            if (base.erreurInsertion) {
              const erreur = base.erreurInsertion
              base.erreurInsertion = null
              return ok({ data: null, error: erreur })
            }
            base.ecritures.push(ecriture)
            base.lignes.push({ id: `r${base.lignes.length + 1}`, envois: 1, ...ecriture.valeurs })
          } else if (ecriture?.type === 'update') {
            base.ecritures.push(ecriture)
            for (const l of trouvees()) Object.assign(l, ecriture.valeurs)
          }
          return ok({ data: [], error: null })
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
  base.ecritures = []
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
})

describe('calculerAvancement', () => {
  const DEPTS = [
    { id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 15 },
    { id: 'prod', label: 'Production', famille: 'production' as const, effectif: 10 },
  ]
  it('compte les réponses par département et à part les « Autre »', () => {
    const a = calculerAvancement(['maint', 'maint', 'prod', 'autre', 'inconnu'], DEPTS)
    expect(a.total).toBe(5)
    expect(a.parDepartement).toEqual([
      { id: 'maint', label: 'Maintenance', effectif: 15, reponses: 2 },
      { id: 'prod', label: 'Production', effectif: 10, reponses: 1 },
    ])
    expect(a.autres).toBe(2)
  })
})
