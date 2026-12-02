import { describe, expect, it } from 'vitest'
import { applyPatch } from './patch'
import { DEFAULT_DRIP_CONFIG, type DripConfig } from './rules'

const cfg = (patch: Partial<DripConfig> = {}): DripConfig => ({ ...DEFAULT_DRIP_CONFIG, ...patch })
const none = { others: [] }

describe('applyPatch', () => {
  const others = [{ slot: 2, config: cfg({ name: 'Bureautique soir', group_id: '120363000000000001@g.us' }) }]

  it('un groupe = une campagne : refus avec le nom de la campagne', () => {
    expect(applyPatch(cfg(), { group_id: '120363000000000001@g.us' }, { others })).toBe('Ce groupe a déjà sa campagne (Bureautique soir).')
    expect(applyPatch(cfg(), { group_id: '120363000000000002@g.us' }, { others })).toMatchObject({ group_id: '120363000000000002@g.us' })
  })
  it('valide les bornes avec un message en clair', () => {
    expect(applyPatch(cfg(), { per_category: 9 }, none)).toBe('per_category entre 1 et 5')
    expect(applyPatch(cfg(), { per_channel: { facebook_posts: -1 } }, none)).toBe('per_channel.facebook_posts entre 0 et 5')
    expect(applyPatch(cfg(), { group_id: 'x' }, none)).toBe('group_id invalide (attendu : …@g.us)')
    expect(applyPatch(cfg(), { channel_id: 'x' }, none)).toBe('channel_id invalide (attendu : …@newsletter)')
    expect(applyPatch(cfg(), { media_batch: -2 }, none)).toBe('media_batch invalide')
  })
  it('fusionne les canaux, null retire le réglage fin', () => {
    const start = cfg({ per_channel: { status: 3 } })
    const next = applyPatch(start, { products_channels: { instagram: true }, per_channel: { status: null } }, none) as DripConfig
    expect(next.products_channels).toEqual({ group: true, status: false, channel: false, facebook: false, instagram: true })
    expect(next.per_channel).toEqual({})
  })
  it('repositionner le curseur lève le verrou ; changer de catégories remet la boucle à zéro', () => {
    const start = cfg({ cursor: 4, last_run_at: '2026-12-02T08:00:00.000Z', categories: ['Langues'] })
    expect((applyPatch(start, { cursor: 1 }, none) as DripConfig).last_run_at).toBeNull()
    const moved = applyPatch(start, { categories: ['Bureautique'] }, none) as DripConfig
    expect(moved.cursor).toBe(0)
    expect(moved.last_run_at).toBeNull()
    const same = applyPatch(start, { categories: ['Langues'] }, none) as DripConfig
    expect(same.cursor).toBe(4)
  })
  it('nom vide → null ; heures nettoyées ; interrupteurs booléens seulement', () => {
    const next = applyPatch(cfg({ name: 'X' }), { name: '  ', product_hours: [21, 9, 9], enabled: 'oui', products_enabled: false }, none) as DripConfig
    expect(next.name).toBeNull()
    expect(next.product_hours).toEqual([9, 21])
    expect(next.enabled).toBe(false)
    expect(next.products_enabled).toBe(false)
  })
})
