import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MEDIA_KEY } from '@/lib/diffusion/rules'
import { purgeExpiredLibrary } from './library-purge'

const NOW = new Date('2026-12-22T12:00:00.000Z')
const HOUR = 3_600_000
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const file = (n: number, ageHours: number) => ({
  id: uuid(n),
  storage_path: `${uuid(n)}.jpg`,
  created_at: new Date(NOW.getTime() - ageHours * HOUR).toISOString(),
})
const annonce = (n: number) => ({ id: uuid(n), kind: 'image', title: `A${n}`, caption: '', active: true, created_at: NOW.toISOString() })

/** Faux Supabase en mémoire : table, réglages et bucket. */
function fake(files: ReturnType<typeof file>[], annonces: ReturnType<typeof annonce>[] = [], storageFails = false) {
  const state = {
    files: [...files],
    annonces: annonces as { id: string }[],
    bucket: new Set([...files.map((f) => f.storage_path), 'requests/r1/photo.jpg']),
  }
  const library = {
    select: () => ({
      lt: (_c: string, before: string) => ({
        order: () => ({
          limit: async (n: number) => ({ data: state.files.filter((f) => f.created_at < before).slice(0, n), error: null }),
        }),
      }),
    }),
    delete: () => ({
      in: async (_c: string, ids: string[]) => {
        state.files = state.files.filter((f) => !ids.includes(f.id))
        return { error: null }
      },
    }),
  }
  const settings = {
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: state.annonces } }) }) }),
    upsert: async (row: { key: string; value: { id: string }[] }) => {
      expect(row.key).toBe(MEDIA_KEY)
      state.annonces = row.value
      return { error: null }
    },
  }
  const client = {
    from: (t: string) => (t === 'wa_media_library' ? library : settings),
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          expect(bucket).toBe('inbox-media')
          if (storageFails) return { error: { message: 'indisponible' } }
          paths.forEach((p) => state.bucket.delete(p))
          return { error: null }
        },
      }),
    },
  } as unknown as SupabaseClient
  return { client, state }
}

describe('suppression automatique de la médiathèque', () => {
  it('supprime ligne, fichier et annonce après 3 jours, et garde le reste', async () => {
    const { client, state } = fake([file(1, 73), file(2, 71)], [annonce(1), annonce(2)])
    expect(await purgeExpiredLibrary(client, NOW)).toBe(1)
    expect(state.files.map((f) => f.id)).toEqual([uuid(2)])
    expect(state.annonces.map((a) => a.id)).toEqual([uuid(2)])
    expect([...state.bucket].sort()).toEqual([`${uuid(2)}.jpg`, 'requests/r1/photo.jpg'])
  })

  it('traite plusieurs lots', async () => {
    const { client, state } = fake(Array.from({ length: 250 }, (_, i) => file(i, 100)))
    expect(await purgeExpiredLibrary(client, NOW)).toBe(250)
    expect(state.files).toEqual([])
  })

  it('stockage en échec : les lignes restent, pour réessayer au passage suivant', async () => {
    const { client, state } = fake([file(1, 80)], [], true)
    await expect(purgeExpiredLibrary(client, NOW)).rejects.toThrow('stockage')
    expect(state.files).toHaveLength(1)
  })
})
