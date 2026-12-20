// ============================================
// Fausse base en mémoire pour les tests du copilote (jamais importée par l'app)
// ============================================
// Reproduit le sous-ensemble de PostgREST utilisé par le copilote :
// select (dont count/head), eq, in, gte, lte, ilike, not, or (verrou), order, limit,
// maybeSingle, update, upsert (clé simple ou composée), insert, delete.

type Row = Record<string, unknown>

export const FAKE_NOW = '2026-12-17T10:00:00.000Z'

/**
 * @param primaryKeys colonne unique par table : un insert en double rend
 * l'erreur Postgres 23505, comme la vraie base.
 */
export function fakeDb(tables: Record<string, Row[]> = {}, primaryKeys: Record<string, string> = {}) {
  const t = (name: string) => (tables[name] ??= [])
  const from = (name: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let patch: Row | null = null
    let remove = false
    let countOnly = false
    let sort: { col: string; asc: boolean } | null = null
    let max = Infinity
    let skip = 0
    const rows = () => {
      let out = t(name).filter((r) => filters.every((f) => f(r)))
      if (sort) {
        const { col, asc } = sort
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1))
      }
      return out.slice(skip, skip + max)
    }
    const q = {
      select: (_cols?: string, opts?: { count?: string; head?: boolean }) => ((countOnly = !!opts?.head), q),
      eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), q),
      neq: (col: string, val: unknown) => (filters.push((r) => r[col] !== val), q),
      gte: (col: string, val: string) => (filters.push((r) => String(r[col]) >= val), q),
      lte: (col: string, val: string) => (filters.push((r) => String(r[col]) <= val), q),
      in: (col: string, vals: unknown[]) => (filters.push((r) => vals.includes(r[col])), q),
      ilike: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, '').toLowerCase()
        filters.push((r) => String(r[col] ?? '').toLowerCase().includes(needle))
        return q
      },
      not: (col: string) => (filters.push((r) => r[col] != null), q),
      or: (expr: string) => {
        const cutoff = /lt\."([^"]+)"/.exec(expr)?.[1] ?? ''
        filters.push((r) => r.copilot_lock_at == null || String(r.copilot_lock_at) < cutoff)
        return q
      },
      order: (col: string, o?: { ascending?: boolean }) => ((sort = { col, asc: o?.ascending !== false }), q),
      limit: (n: number) => ((max = n), q),
      range: (a: number, b: number) => ((skip = a), (max = b - a + 1), q),
      update: (p: Row) => ((patch = p), q),
      delete: () => ((remove = true), q),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => void) => {
        const found = rows()
        if (patch) for (const r of found) Object.assign(r, patch)
        if (remove) tables[name] = t(name).filter((r) => !found.includes(r))
        resolve(countOnly ? { count: found.length, data: null, error: null } : { data: found, error: null })
      },
      upsert: async (row: Row, opts?: { onConflict?: string }) => {
        const keys = (opts?.onConflict ?? 'key').split(',')
        const i = t(name).findIndex((r) => keys.every((k) => r[k] === row[k]))
        const stamped = { ...row, updated_at: FAKE_NOW }
        if (i >= 0) t(name)[i] = stamped
        else t(name).push(stamped)
        return { error: null }
      },
      insert: async (row: Row) => {
        const pk = primaryKeys[name]
        if (pk && t(name).some((r) => r[pk] === row[pk])) return { error: { code: '23505' } }
        t(name).push({ created_at: FAKE_NOW, updated_at: FAKE_NOW, ...row })
        return { error: null }
      },
    }
    return q
  }
  return { db: { from } as never, tables }
}
