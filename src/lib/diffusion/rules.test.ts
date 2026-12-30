import { describe, expect, it } from 'vitest'
import {
  alreadyRanThisHour,
  announcementsPerSlot,
  buildDripPlan,
  buildMediaBatch,
  campaignTitle,
  dailyVolume,
  DEFAULT_DRIP_CONFIG,
  emptyReport,
  localHour,
  localHourKey,
  maxProductsPerHour,
  nextFreeDripSlot,
  normalizeDripConfig,
  normalizeMedia,
  offerCategory,
  offerWindow,
  parseDripSlot,
  pickIndex,
  productsFor,
  publishableCategories,
  summarizeReport,
  trackedLink,
  type DiffusionOffer,
  type DripConfig,
  type MediaItem,
} from './rules'

const TZ = 'Africa/Libreville'
const cfg = (patch: Partial<DripConfig> = {}): DripConfig => ({ ...DEFAULT_DRIP_CONFIG, ...patch })
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function offer(n: number, patch: Partial<DiffusionOffer> = {}): DiffusionOffer {
  return {
    key: `formation:${uuid(n)}`,
    source: 'formation',
    id: uuid(n),
    group: 'formation',
    title: `Formation *${n}*`,
    subtitle: null,
    price: 25000,
    cover: `/covers/${n}.jpg`,
    coverUrl: `https://www.studia.academy/covers/${n}.jpg`,
    url: `https://www.studia.academy/formations/en-ligne/f-${n}`,
    ref: `f-${n}`,
    date: null,
    place: null,
    duration: '6 h',
    category: 'Bureautique',
    ...patch,
  }
}

function media(n: number, patch: Partial<MediaItem> = {}): MediaItem {
  return { id: uuid(n), kind: 'image', title: `Visuel ${n}`, caption: `Légende ${n}`, active: true, created_at: '2026-12-01T10:00:00.000Z', ...patch }
}

describe('emplacements', () => {
  it('parseDripSlot borne entre 1 et 12', () => {
    expect(parseDripSlot('3')).toBe(3)
    expect(parseDripSlot(13)).toBe(1)
    expect(parseDripSlot('abc')).toBe(1)
  })
  it('nextFreeDripSlot rend le premier libre, ou null', () => {
    expect(nextFreeDripSlot([1, 2, 4])).toBe(3)
    expect(nextFreeDripSlot(Array.from({ length: 12 }, (_, i) => i + 1))).toBeNull()
  })
})

describe('normalizeDripConfig', () => {
  it('objet vide ou valeur absurde → défauts (sans périmètre explicite : toutes les annonces)', () => {
    const legacy = { ...DEFAULT_DRIP_CONFIG, media_scope: 'all' }
    expect(normalizeDripConfig({})).toEqual(legacy)
    expect(normalizeDripConfig(null)).toEqual(legacy)
    expect(normalizeDripConfig([1, 2])).toEqual(legacy)
  })
  it('une campagne neuve garde son périmètre « sélection »', () => {
    expect(normalizeDripConfig(DEFAULT_DRIP_CONFIG)).toEqual(DEFAULT_DRIP_CONFIG)
  })
  it('borne les nombres et nettoie les heures', () => {
    const c = normalizeDripConfig({ per_category: 99, per_hour_other: -3, product_hours: [18, 9, 9, 24, 'x', 3.5, 0], cursor: -5 })
    expect(c.per_category).toBe(5)
    expect(c.per_hour_other).toBe(1)
    expect(c.product_hours).toEqual([0, 9, 18])
    expect(c.cursor).toBe(0)
  })
  it('liste d’heures vide → heures par défaut', () => {
    expect(normalizeDripConfig({ product_hours: [], media_hours: [99] }).product_hours).toEqual([9, 12, 15, 18, 21])
    expect(normalizeDripConfig({ media_hours: [99] }).media_hours).toEqual([10])
  })
  it('rejette les identifiants de groupe et de chaîne mal formés', () => {
    const c = normalizeDripConfig({ group_id: 'pas-un-groupe', channel_id: '120363000000000000@newsletter' })
    expect(c.group_id).toBeNull()
    expect(c.channel_id).toBe('120363000000000000@newsletter')
  })
  it('per_channel : _posts accepte 0, les autres au moins 1', () => {
    const c = normalizeDripConfig({ per_channel: { facebook_posts: 0, status: 0, bidon: 3 } })
    expect(c.per_channel).toEqual({ facebook_posts: 0, status: 1 })
  })
  it('sans périmètre explicite, une sélection vide reste « toutes »', () => {
    expect(normalizeDripConfig({ media_ids: [] }).media_scope).toBe('all')
    expect(normalizeDripConfig({ media_ids: [uuid(1)] }).media_scope).toBe('selected')
  })
})

describe('rythmes', () => {
  it('productsFor : groupe = per_category, per_channel prime sur per_hour_other', () => {
    const c = cfg({ per_category: 4, per_hour_other: 2, per_channel: { instagram: 1 } })
    expect(productsFor(c, 'group')).toBe(4)
    expect(productsFor(c, 'status')).toBe(2)
    expect(productsFor(c, 'instagram')).toBe(1)
    expect(maxProductsPerHour(c)).toBe(4)
  })
})

describe('dailyVolume', () => {
  it('campagne en pause → tout à zéro', () => {
    expect(Object.values(dailyVolume(cfg({ enabled: false }), 3)).every((n) => n === 0)).toBe(true)
  })
  it('offres seules dans le groupe : en-tête + offres par créneau', () => {
    const v = dailyVolume(cfg({ enabled: true, product_hours: [9, 18], per_category: 3 }), 0)
    expect(v.group).toBe(8)
  })
  it('annonces sur Facebook : publication + story doublent le volume', () => {
    const c = cfg({
      enabled: true,
      products_enabled: false,
      announcements_enabled: true,
      media_hours: [10],
      announce_channels: { group: true, status: false, channel: false, facebook: true, instagram: true },
      announce_posts: { facebook: true, instagram: false },
    })
    const v = dailyVolume(c, 2)
    expect(v).toEqual({ group: 2, status: 0, channel: 0, facebook: 4, instagram: 2 })
  })
})

describe('heure locale', () => {
  it('Libreville = UTC+1, changement de jour compris', () => {
    const d = new Date('2026-12-01T23:30:00.000Z')
    expect(localHour(d, TZ)).toBe(0)
    expect(localHourKey(d, TZ)).toBe('2026-12-02-00')
  })
  it('alreadyRanThisHour : même heure locale → vrai ; date invalide → faux', () => {
    const now = new Date('2026-12-02T08:55:00.000Z')
    expect(alreadyRanThisHour('2026-12-02T08:01:00.000Z', now, TZ)).toBe(true)
    expect(alreadyRanThisHour('2026-12-02T07:59:00.000Z', now, TZ)).toBe(false)
    expect(alreadyRanThisHour('pas une date', now, TZ)).toBe(false)
    expect(alreadyRanThisHour(null, now, TZ)).toBe(false)
  })
})

describe('catégories', () => {
  it('offerCategory : rubrique, sinon collection', () => {
    expect(offerCategory({ group: 'formation', category: 'Langues' })).toBe('Langues')
    expect(offerCategory({ group: 'formation', category: null })).toBe('Formations en ligne')
    expect(normalizeDripConfig({ categories: ['Langues', 'Upgrade Métier'] }).categories).toEqual(['Langues', 'Ateliers métier'])
    expect(offerCategory({ group: 'metier', category: 'Langues' })).toBe('Ateliers métier')
    expect(offerCategory({ group: 'evenement' })).toBe('Événements')
  })
  it('publishableCategories : sans couverture → exclue ; ordre formations, métier, événements', () => {
    const list = [
      offer(1, { group: 'evenement', source: 'evenement' }),
      offer(2, { group: 'metier' }),
      offer(3, { category: 'Langues' }),
      offer(4, { coverUrl: null, category: 'Vide' }),
      offer(5),
    ]
    expect(publishableCategories(list).map((c) => c.name)).toEqual(['Langues', 'Bureautique', 'Ateliers métier', 'Événements'])
    expect(publishableCategories(list, ['bureautique']).map((c) => c.name)).toEqual(['Bureautique'])
  })
  it('pickIndex : curseur négatif, supérieur au total, liste vide', () => {
    expect(pickIndex(-1, 3)).toBe(2)
    expect(pickIndex(7, 3)).toBe(1)
    expect(pickIndex(0, 0)).toBe(-1)
  })
  it('offerWindow avance d’une fenêtre à chaque tour complet, avec enroulement', () => {
    const list = ['a', 'b', 'c', 'd', 'e']
    expect(offerWindow(list, 0, 2, 3)).toEqual(['a', 'b', 'c'])
    expect(offerWindow(list, 1, 2, 3)).toEqual(['a', 'b', 'c'])
    expect(offerWindow(list, 2, 2, 3)).toEqual(['d', 'e', 'a'])
    expect(offerWindow(['a'], 4, 2, 3)).toEqual(['a'])
  })
})

describe('buildDripPlan', () => {
  it('rien de publiable → null', () => {
    expect(buildDripPlan([], cfg(), 1)).toBeNull()
  })
  it('planifie maxProductsPerHour offres avec liens suivis et légendes réseaux sans mise en forme', () => {
    const cats = publishableCategories([offer(1), offer(2), offer(3), offer(4), offer(5, { category: 'Langues' })])
    const plan = buildDripPlan(cats, cfg({ per_category: 2, per_channel: { status: 4 } }), 3)
    expect(plan?.category).toBe('Bureautique')
    expect(plan?.total).toBe(2)
    expect(plan?.products).toHaveLength(4)
    const first = plan!.products[0]
    expect(first.caption).toContain('utm_source=group')
    expect(first.caption).toContain('utm_campaign=diffusion-3')
    expect(first.caption).toContain('25')
    expect(first.social).not.toMatch(/[*]/)
    expect(first.social).toContain('utm_source=facebook')
    expect(plan!.header).toContain('*Bureautique*')
  })
  it('le curseur suivant passe à la catégorie suivante', () => {
    const cats = publishableCategories([offer(1), offer(2, { category: 'Langues' })])
    expect(buildDripPlan(cats, cfg({ cursor: 1 }), 1)?.category).toBe('Langues')
    expect(buildDripPlan(cats, cfg({ cursor: 2 }), 1)?.category).toBe('Bureautique')
  })
})

describe('trackedLink', () => {
  it('ajoute les paramètres de suivi sans casser l’adresse', () => {
    expect(trackedLink('https://www.studia.academy/formations/presentiel?x=1', 'status', 2)).toBe(
      'https://www.studia.academy/formations/presentiel?x=1&utm_source=status&utm_medium=diffusion&utm_campaign=diffusion-2',
    )
    expect(trackedLink('pas une adresse', 'group', 1)).toBe('pas une adresse')
  })
})

describe('médiathèque', () => {
  it('normalizeMedia : id non uuid écarté, doublon retiré, vidéo reconnue', () => {
    const list = normalizeMedia([{ id: 'x' }, { id: uuid(1), kind: 'video' }, { id: uuid(1) }, 'bidon'])
    expect(list).toHaveLength(1)
    expect(list[0].kind).toBe('video')
  })
  it('buildMediaBatch : 0 → toutes ; N → N en boucle avec enroulement', () => {
    const items = [media(1), media(2), media(3)]
    expect(buildMediaBatch(items, cfg({ media_scope: 'all' }), 1)).toHaveLength(3)
    const batch = buildMediaBatch(items, cfg({ media_scope: 'all', media_batch: 2, media_cursor: 2 }), 1)
    expect(batch.map((b) => b.item.id)).toEqual([uuid(3), uuid(1)])
    expect(batch[0].caption).toContain('Légende 3')
    expect(batch[0].caption).toContain('utm_source=media')
  })
  it('sélection vide → aucune ; annonce inactive exclue', () => {
    const items = [media(1), media(2, { active: false })]
    expect(buildMediaBatch(items, cfg({ media_scope: 'selected', media_ids: [] }), 1)).toEqual([])
    expect(announcementsPerSlot(items, cfg({ media_scope: 'all' }))).toBe(1)
  })
})

describe('summarizeReport', () => {
  it('canal désactivé absent, non configuré en ⚙︎, erreurs comptées', () => {
    const r = emptyReport()
    r.group.sent = 4
    r.status.skipped = 'disabled'
    r.channel.skipped = 'disabled'
    r.facebook.skipped = 'not_configured'
    r.instagram.sent = 1
    r.instagram.errors.push('Graph 400')
    expect(summarizeReport(r)).toBe('groupe 4 · facebook ⚙︎ · instagram 1 (1 err.)')
  })
})

describe('campaignTitle', () => {
  it('nom, sinon groupe, sinon catégories, sinon numéro', () => {
    expect(campaignTitle(cfg({ name: 'Soirée' }), 1, 'Groupe A')).toBe('Soirée')
    expect(campaignTitle(cfg(), 1, 'Groupe A')).toBe('Groupe A')
    expect(campaignTitle(cfg({ categories: ['Langues'] }), 1)).toBe('Langues')
    expect(campaignTitle(cfg(), 7)).toBe('Campagne 7')
  })
})
