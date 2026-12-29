import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { lireConcoursPublie, lireConcoursPublies, lireContactsInternes, lireTousConcours } from './service'

/** Fausse base : note les colonnes demandées et rend la réponse donnée. */
function fausse(reponse: { data: unknown; error: unknown }) {
  const colonnes: string[] = []
  const chaine: Record<string, unknown> = {}
  for (const m of ['eq', 'not', 'maybeSingle']) chaine[m] = () => chaine
  chaine.then = (ok: (r: unknown) => unknown) => Promise.resolve(reponse).then(ok)
  const db = { from: () => ({ select: (c: string) => (colonnes.push(c), chaine) }) } as unknown as SupabaseClient
  return { db, colonnes }
}

describe('contacts des centres d’examen', () => {
  it('ne sont lus ni par les pages publiques ni par la lecture partagée avec l’agent', async () => {
    const { db, colonnes } = fausse({ data: [], error: null })
    await lireConcoursPublies(db)
    await lireConcoursPublie(db, 'concours-capesa-ise')
    await lireTousConcours(db)
    expect(colonnes).toHaveLength(3)
    for (const c of colonnes) expect(c).not.toContain('contacts_internes')
  })

  it('arrivent par fiche dans l’admin, et restent vides si la colonne manque', async () => {
    expect(await lireContactsInternes(fausse({ data: [{ id: 'a', contacts_internes: 'Centre' }], error: null }).db)).toEqual({ a: 'Centre' })
    expect(await lireContactsInternes(fausse({ data: null, error: { code: '42703' } }).db)).toEqual({})
  })

  it('ne sont pas écrits dans la migration, car le dépôt est public', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20270108120000_concours_capesa_guide.sql'), 'utf8')
    expect(sql).not.toMatch(/@|\(\+\d{3}\)|BP \d/)
  })
})
