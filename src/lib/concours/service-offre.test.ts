import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { enregistrerFichesAgent, lireAvecOffre } from './service'

describe('lireAvecOffre', () => {
  it('relit sans la colonne quand la base ne l’a pas encore', async () => {
    const lire = vi.fn(async (o: string) => (o ? { data: null, error: { code: '42703' } } : { data: [1], error: null }))
    expect(await lireAvecOffre<{ data: number[] | null; error: { code?: string } | null }>(lire)).toEqual({ data: [1], error: null })
    expect(lire.mock.calls.map((c) => c[0])).toEqual([', offre', ''])
  })
  it('ne relit pas après une autre erreur', async () => {
    const lire = vi.fn(async () => ({ data: null, error: { code: '500' } }))
    await lireAvecOffre(lire)
    expect(lire).toHaveBeenCalledTimes(1)
  })
})

/** Base factice : renvoie les fiches connues et note ce qui est écrit. */
function base(existantes: object[]) {
  const ecrits: Array<{ geste: string; ligne: Record<string, unknown> }> = []
  const fin = { select: () => ({ single: async () => ({ data: { id: '1', slug: 's' }, error: null }) }) }
  const db = {
    from: () => ({
      select: () => ({ in: async () => ({ data: existantes }) }),
      insert: (ligne: Record<string, unknown>) => (ecrits.push({ geste: 'insert', ligne }), fin),
      update: (ligne: Record<string, unknown>) => (ecrits.push({ geste: 'update', ligne }), { eq: () => fin }),
    }),
  } as unknown as SupabaseClient
  return { db, ecrits }
}

const ficheAgent = {
  ref_agent: 'CC-057',
  famille: 'stage',
  zone: 'afrique_ouest',
  offre: 'inscription_seule',
  intitule: 'Stage UNOPS',
  organisme: 'UNOPS',
  statut: 'ouvert',
  url_officielle: 'https://careers.unops.org/',
  date_verif: '2026-12-30',
}

describe('offre envoyée par l’agent', () => {
  it('est enregistrée à la création', async () => {
    const { db, ecrits } = base([])
    await enregistrerFichesAgent(db, [ficheAgent])
    expect(ecrits[0]).toMatchObject({ geste: 'insert', ligne: { offre: 'inscription_seule', publie: false } })
  })
  it('ne remplace pas le choix de l’équipe à la mise à jour', async () => {
    const { db, ecrits } = base([{ id: '1', ref_agent: 'CC-057', slug: 's', image_origine: null }])
    await enregistrerFichesAgent(db, [{ ...ficheAgent, offre: 'preparation' }])
    expect(ecrits[0]!.geste).toBe('update')
    expect(ecrits[0]!.ligne).not.toHaveProperty('offre')
  })
})
