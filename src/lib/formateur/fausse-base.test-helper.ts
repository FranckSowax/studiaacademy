// ============================================
// Fausse base Supabase pour les tests de l'espace formateur
// ============================================
// Tables en mémoire et requêtes chaînables (select, insert, update, filtres
// eq / neq / is / not / in / ilike, limit, maybeSingle). Les colonnes et les
// alias de chemin JSON ne sont pas interprétés : chaque ligne renvoie tous ses
// champs, il suffit donc d'y mettre l'alias attendu (ex. `animateur`).

type Ligne = Record<string, unknown>
type Filtre = (ligne: Ligne) => boolean
interface Erreur {
  code: string
}
interface Reponse {
  data: unknown
  error: Erreur | null
  count?: number | null
}

const sansEchappement = (motif: string) => motif.replace(/\\(.)/g, '$1').toLowerCase()

export class FausseBase {
  tables: Record<string, Ligne[]> = {}
  /** Nombre d'appels à `from()` : prouve qu'une action refusée n'a rien lu ni écrit. */
  acces = 0
  /** Erreur renvoyée par toute requête sur la table. */
  erreurs: Record<string, Erreur | undefined> = {}
  /** Erreur renvoyée par les insertions seulement. */
  erreursInsertion: Record<string, Erreur | undefined> = {}
  /** Valeurs par défaut des colonnes, comme en base (ex. `notifications.is_read = false`). */
  defauts: Record<string, Ligne> = { notifications: { is_read: false } }
  /**
   * Appelé au début de l'exécution de chaque requête, avant les filtres.
   * Peut renvoyer une erreur pour cette requête seulement (ex. la liste des
   * fiches, reconnue à `order`), ou modifier les tables pour simuler une
   * écriture concurrente entre une lecture et une mise à jour.
   */
  avantRequete?: (requete: { table: string; operation: 'select' | 'insert' | 'update'; appels: string[] }) => Erreur | undefined
  private compteur = 0

  constructor(tables: Record<string, Ligne[]> = {}) {
    this.tables = structuredClone(tables)
  }

  lignes(table: string): Ligne[] {
    return (this.tables[table] ??= [])
  }

  client() {
    return { from: (table: string) => this.requete(table) }
  }

  private requete(table: string) {
    this.acces++
    const filtres: Filtre[] = []
    let operation: 'select' | 'insert' | 'update' = 'select'
    let valeurs: Ligne = {}
    let tete = false
    let limite = Number.POSITIVE_INFINITY
    const appels: string[] = []

    const executer = (): Reponse => {
      const erreurPonctuelle = this.avantRequete?.({ table, operation, appels })
      if (erreurPonctuelle) return { data: null, error: erreurPonctuelle, count: null }
      const erreur = this.erreurs[table]
      if (erreur) return { data: null, error: erreur, count: null }
      const lignes = this.lignes(table)
      if (operation === 'insert') {
        const erreurInsertion = this.erreursInsertion[table]
        if (erreurInsertion) return { data: null, error: erreurInsertion }
        this.compteur += 1
        lignes.push({
          id: `id-${this.compteur}`,
          created_at: new Date(Date.now() + this.compteur).toISOString(),
          ...this.defauts[table],
          ...valeurs,
        })
        return { data: null, error: null }
      }
      const retenues = lignes.filter((l) => filtres.every((f) => f(l)))
      if (operation === 'update') {
        for (const l of retenues) Object.assign(l, valeurs)
        return { data: retenues.map((l) => ({ id: l.id })), error: null }
      }
      if (tete) return { data: null, error: null, count: retenues.length }
      return { data: retenues.slice(0, limite), error: null, count: retenues.length }
    }

    const requete = {
      select(_colonnes?: string, options?: { head?: boolean }) {
        if (options?.head) tete = true
        return requete
      },
      insert(v: Ligne) {
        operation = 'insert'
        valeurs = v
        return requete
      },
      update(v: Ligne) {
        operation = 'update'
        valeurs = v
        return requete
      },
      eq: (c: string, v: unknown) => (filtres.push((l) => l[c] === v), requete),
      neq: (c: string, v: unknown) => (filtres.push((l) => l[c] !== v), requete),
      is: (c: string, v: null) => (filtres.push((l) => (l[c] ?? null) === v), requete),
      not: (c: string, _op: 'is', v: null) => (filtres.push((l) => (l[c] ?? null) !== v), requete),
      in: (c: string, v: unknown[]) => (filtres.push((l) => v.includes(l[c])), requete),
      ilike: (c: string, motif: string) =>
        (filtres.push((l) => typeof l[c] === 'string' && (l[c] as string).toLowerCase() === sansEchappement(motif)), requete),
      order: () => (appels.push('order'), requete),
      limit: (n: number) => ((limite = n), requete),
      maybeSingle: async (): Promise<Reponse> => {
        appels.push('maybeSingle')
        const r = executer()
        return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error }
      },
      then: (ok: (r: Reponse) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(executer()).then(ok, ko),
    }
    return requete
  }
}
