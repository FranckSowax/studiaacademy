/**
 * Faux client Supabase « service » pour les tests : tables en mémoire,
 * filtres eq/in, stockage simulé. Aucun réseau.
 *
 * `base.erreurs` simule une panne : `base.erreurs.formation_ressources = { update: { code: 'XX000' } }`
 * fait échouer les `update` de cette table sans rien écrire ; la clé `storage`
 * vise le stockage (`upload`, `remove`, `createSignedUrl`).
 */

type Ligne = Record<string, unknown>
type Operation = 'select' | 'insert' | 'update' | 'delete' | 'upload' | 'remove' | 'createSignedUrl'
type Erreur = { code: string }

export const base = {
  tables: {} as Record<string, Ligne[]>,
  /** Chemins envoyés dans le stockage. */
  fichiers: [] as string[],
  /** Chemins supprimés du stockage. */
  supprimes: [] as string[],
  /** Nombre de clients service créés : 0 prouve qu'aucune donnée n'a été lue. */
  clients: 0,
  /** Pannes simulées, par table (ou `storage`) et par type d'opération. */
  erreurs: {} as Record<string, Partial<Record<Operation, Erreur>>>,
}

let compteur = 0
const idSuivant = () => `00000000-0000-4000-8000-${String(++compteur).padStart(12, '0')}`

export function reinitialiser(tables: Record<string, Ligne[]>) {
  base.tables = tables
  base.fichiers = []
  base.supprimes = []
  base.clients = 0
  base.erreurs = {}
  compteur = 0
}

export function fauxClientService() {
  base.clients++
  return {
    storage: {
      from: () => ({
        upload: async (chemin: string) => {
          const error = base.erreurs.storage?.upload ?? null
          if (!error) base.fichiers.push(chemin)
          return { error }
        },
        remove: async (chemins: string[]) => {
          const error = base.erreurs.storage?.remove ?? null
          if (!error) base.supprimes.push(...chemins)
          return { error }
        },
        // Comme storage-js : une URL absolue qui porte déjà un paramètre `token`.
        createSignedUrl: async (chemin: string) => {
          const error = base.erreurs.storage?.createSignedUrl ?? null
          return error ? { data: null, error } : { data: { signedUrl: `https://stockage.test/${chemin}?token=t` }, error: null }
        },
      }),
    },
    from(table: string) {
      const filtres: ((l: Ligne) => boolean)[] = []
      const filtrer = (test: (l: Ligne) => boolean) => (filtres.push(test), requete)
      let type: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let valeurs: Ligne | Ligne[] | null = null
      const correspond = (l: Ligne) => filtres.every((test) => test(l))
      const executer = (): { data: Ligne[]; error: Erreur | null } => {
        const panne = base.erreurs[table]?.[type]
        if (panne) return { data: [], error: panne }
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
      const premiere = (r: { data: Ligne[]; error: Erreur | null }) => ({ data: r.data[0] ?? null, error: r.error })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- chaîne fluide d'un faux client de test
      const requete: any = {
        select: () => requete,
        order: () => requete,
        limit: () => requete,
        eq: (c: string, v: unknown) => filtrer((l) => l[c] === v),
        neq: (c: string, v: unknown) => filtrer((l) => l[c] !== null && l[c] !== undefined && l[c] !== v),
        in: (c: string, v: unknown[]) => filtrer((l) => v.includes(l[c])),
        lt: (c: string, v: string) => filtrer((l) => String(l[c]) < v),
        is: (c: string, v: null) => filtrer((l) => (l[c] ?? null) === v),
        not: () => requete,
        insert: (v: Ligne | Ligne[]) => ((type = 'insert'), (valeurs = v), requete),
        // Avec `onConflict`, une ligne existante de même clé est modifiée, comme en base.
        upsert: (v: Ligne | Ligne[], options?: { onConflict?: string }) => {
          const cles = options?.onConflict?.split(',') ?? []
          const existe = cles.length > 0 && !Array.isArray(v) && (base.tables[table] ?? []).some((l) => cles.every((c) => l[c] === v[c]))
          if (existe) cles.forEach((c) => filtrer((l) => l[c] === (v as Ligne)[c]))
          type = existe ? 'update' : 'insert'
          valeurs = v
          return requete
        },
        update: (v: Ligne) => ((type = 'update'), (valeurs = v), requete),
        delete: () => ((type = 'delete'), requete),
        single: async () => premiere(executer()),
        maybeSingle: async () => premiere(executer()),
        then: (suite: (r: { data: Ligne[]; error: Erreur | null }) => unknown) => suite(executer()),
      }
      return requete
    },
  }
}
