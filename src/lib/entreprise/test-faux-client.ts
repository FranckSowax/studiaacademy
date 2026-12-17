/**
 * Faux client Supabase « service » pour les tests : tables en mémoire,
 * filtres eq/in, stockage simulé. Aucun réseau.
 */

type Ligne = Record<string, unknown>

export const base = {
  tables: {} as Record<string, Ligne[]>,
  /** Chemins envoyés dans le stockage. */
  fichiers: [] as string[],
  /** Chemins supprimés du stockage. */
  supprimes: [] as string[],
  /** Nombre de clients service créés : 0 prouve qu'aucune donnée n'a été lue. */
  clients: 0,
}

let compteur = 0
const idSuivant = () => `00000000-0000-4000-8000-${String(++compteur).padStart(12, '0')}`

export function reinitialiser(tables: Record<string, Ligne[]>) {
  base.tables = tables
  base.fichiers = []
  base.supprimes = []
  base.clients = 0
  compteur = 0
}

export function fauxClientService() {
  base.clients++
  return {
    storage: {
      from: () => ({
        upload: async (chemin: string) => {
          base.fichiers.push(chemin)
          return { error: null }
        },
        remove: async (chemins: string[]) => {
          base.supprimes.push(...chemins)
          return { error: null }
        },
        createSignedUrl: async (chemin: string) => ({ data: { signedUrl: `https://stockage.test/${chemin}` }, error: null }),
      }),
    },
    from(table: string) {
      const filtres: ((l: Ligne) => boolean)[] = []
      const filtrer = (test: (l: Ligne) => boolean) => (filtres.push(test), requete)
      let type: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let valeurs: Ligne | Ligne[] | null = null
      const correspond = (l: Ligne) => filtres.every((test) => test(l))
      const executer = (): { data: Ligne[]; error: null } => {
        const lignes = (base.tables[table] ??= [])
        if (type === 'insert') {
          const ajoutees = (Array.isArray(valeurs) ? valeurs : [valeurs as Ligne]).map((v) => ({ id: idSuivant(), ...v }))
          lignes.push(...ajoutees)
          return { data: ajoutees, error: null }
        }
        const visees = lignes.filter(correspond)
        if (type === 'update') visees.forEach((l) => Object.assign(l, valeurs))
        if (type === 'delete') base.tables[table] = lignes.filter((l) => !correspond(l))
        return { data: visees, error: null }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- chaîne fluide d'un faux client de test
      const requete: any = {
        select: () => requete,
        order: () => requete,
        limit: () => requete,
        eq: (c: string, v: unknown) => filtrer((l) => l[c] === v),
        in: (c: string, v: unknown[]) => filtrer((l) => v.includes(l[c])),
        lt: (c: string, v: string) => filtrer((l) => String(l[c]) < v),
        is: (c: string, v: null) => filtrer((l) => (l[c] ?? null) === v),
        not: () => requete,
        insert: (v: Ligne | Ligne[]) => ((type = 'insert'), (valeurs = v), requete),
        upsert: (v: Ligne | Ligne[]) => ((type = 'insert'), (valeurs = v), requete),
        update: (v: Ligne) => ((type = 'update'), (valeurs = v), requete),
        delete: () => ((type = 'delete'), requete),
        single: async () => ({ data: executer().data[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: executer().data[0] ?? null, error: null }),
        then: (suite: (r: { data: Ligne[]; error: null }) => unknown) => suite(executer()),
      }
      return requete
    },
  }
}
