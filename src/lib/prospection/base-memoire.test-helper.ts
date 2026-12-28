// ============================================
// Base en mémoire pour les tests de la prospection
// ============================================
// Sous-ensemble du client Supabase utilisé par ces modules. Les valeurs par défaut et les deux
// contraintes qui comptent (verrou de validation, un essai par contact) sont celles de la migration.

export type Ligne = Record<string, unknown>
export const base: Record<string, Ligne[]> = {}
let suivant = 0
export const nouvelId = () => `00000000-0000-4000-8000-${String(++suivant).padStart(12, '0')}`
export const viderBase = () => Object.keys(base).forEach((t) => delete base[t])

const DEFAUTS: Record<string, Ligne> = {
  prospection_actions: { validation_requise: false, valide_le: null, valide_par: null, modele: null, variables: null, erreur: null, envoye_le: null },
  prospect_contacts: { desinscrit: false, principal: false, email: null, whatsapp: null, linkedin_url: null, priorite: null, email_statut: null, poste_statut: null },
  prospect_essais: { debut_le: null, fin_le: null },
}

/** Colonnes NOT NULL avec une valeur par défaut. */
const NON_NULLES: Record<string, string[]> = { prospection_actions: ['validation_requise'] }

/**
 * PostgREST insère un lot avec la réunion des colonnes de ses lignes : une colonne absente d'une ligne
 * mais présente dans une autre vaut NULL, pas la valeur par défaut.
 */
const commeUnLot = (lot: Ligne[]): Ligne[] => {
  const vides = Object.fromEntries(lot.flatMap((l) => Object.keys(l)).map((c) => [c, null]))
  return lot.map((l) => ({ ...vides, ...l }))
}

/** `colonne.eq.false` ou `colonne.not.is.null`, séparés par des virgules. */
function conditionOu(expression: string) {
  const tests = expression.split(',').map((e) => {
    const [col, op, ...reste] = e.split('.')
    if (op === 'eq') return (l: Ligne) => String(l[col]) === reste.join('.')
    if (op === 'not' && reste.join('.') === 'is.null') return (l: Ligne) => (l[col] ?? null) !== null
    throw new Error(`filtre non géré : ${e}`)
  })
  return (l: Ligne) => tests.some((t) => t(l))
}

const verrouRompu = (l: Ligne) =>
  l.validation_requise === true && !l.valide_le && ['email', 'whatsapp'].includes(String(l.canal)) && ['en_cours', 'envoye'].includes(String(l.statut))

function requete(table: string) {
  const filtres: ((l: Ligne) => boolean)[] = []
  let operation: { type: 'select' } | { type: 'insert'; lignes: Ligne[] } | { type: 'update'; valeurs: Ligne } = { type: 'select' }
  let tranche: [number, number] = [0, Infinity]
  let ordre: { col: string; asc: boolean } | null = null
  let colonnes = ''
  const lignes = () => (base[table] ??= [])
  const joindre = (l: Ligne): Ligne => ({
    ...l,
    ...(colonnes.includes('company_profiles(') ? { company_profiles: base.company_profiles?.find((e) => e.id === l.company_id) ?? null } : {}),
    ...(colonnes.includes('company_diagnostic_responses(')
      ? { company_diagnostic_responses: [{ count: (base.company_diagnostic_responses ?? []).filter((r) => r.diagnostic_id === l.id).length }] }
      : {}),
  })
  const executer = (): { data: Ligne[]; error: null | { code: string } } => {
    if (operation.type === 'insert') {
      if (table === 'prospect_essais' && operation.lignes.some((n) => lignes().some((l) => l.contact_id === n.contact_id))) return { data: [], error: { code: '23505' } }
      const lot = commeUnLot(operation.lignes)
      if (lot.some((l) => (NON_NULLES[table] ?? []).some((c) => l[c] === null))) return { data: [], error: { code: '23502' } }
      const crees = lot.map((l) => ({ id: nouvelId(), created_at: new Date().toISOString(), updated_at: 't0', ...DEFAUTS[table], ...l }))
      lignes().push(...crees)
      return { data: crees, error: null }
    }
    let res = lignes().filter((l) => filtres.every((f) => f(l)))
    if (operation.type === 'update') {
      const { valeurs } = operation
      if (table === 'prospection_actions' && res.some((l) => verrouRompu({ ...l, ...valeurs }))) return { data: [], error: { code: '23514' } }
      for (const l of res) Object.assign(l, valeurs, table === 'company_diagnostics' ? { updated_at: `t${++suivant}` } : {})
    }
    if (ordre) {
      const { col, asc } = ordre
      res = [...res].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1))
    }
    return { data: res.slice(...tranche).map(joindre), error: null }
  }
  const un = () => {
    const { data, error } = executer()
    return { data: data[0] ?? null, error }
  }
  const q = {
    select: (c = '') => ((colonnes = c), q),
    insert: (v: Ligne | Ligne[]) => ((operation = { type: 'insert', lignes: Array.isArray(v) ? v : [v] }), q),
    update: (v: Ligne) => ((operation = { type: 'update', valeurs: v }), q),
    eq: (c: string, v: unknown) => (filtres.push((l) => l[c] === v), q),
    neq: (c: string, v: unknown) => (filtres.push((l) => l[c] !== v), q),
    is: (c: string, v: null) => (filtres.push((l) => (l[c] ?? null) === v), q),
    in: (c: string, v: unknown[]) => (filtres.push((l) => v.includes(l[c])), q),
    or: (e: string) => (filtres.push(conditionOu(e)), q),
    gte: (c: string, v: string) => (filtres.push((l) => typeof l[c] === 'string' && (l[c] as string) >= v), q),
    order: (col: string, o?: { ascending?: boolean }) => ((ordre = { col, asc: o?.ascending !== false }), q),
    limit: (n: number) => ((tranche = [0, n]), q),
    range: (a: number, b: number) => ((tranche = [a, b + 1]), q),
    single: async () => {
      const r = un()
      return r.data || r.error ? r : { data: null, error: { code: 'PGRST116' } }
    },
    maybeSingle: async () => un(),
    then: (ok: (r: ReturnType<typeof executer>) => unknown) => Promise.resolve(executer()).then(ok),
  }
  return q
}

export const admin = { from: requete } as never
