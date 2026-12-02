import { describe, expect, it } from 'vitest'
import { metadataPartage } from './partage'

describe('metadataPartage', () => {
  const base = { titre: 'Excel pour la gestion', description: 'Maîtrisez Excel.', chemin: '/formations/en-ligne/excel' }

  it("met l'image de couverture en Open Graph et en grande carte Twitter", () => {
    const m = metadataPartage({ ...base, image: 'https://cdn.exemple.test/cover.jpg' })
    expect(m.openGraph).toMatchObject({
      title: 'Excel pour la gestion',
      description: 'Maîtrisez Excel.',
      url: '/formations/en-ligne/excel',
      siteName: 'Studia Academy',
      locale: 'fr_GA',
      type: 'website',
      images: [{ url: 'https://cdn.exemple.test/cover.jpg', alt: 'Excel pour la gestion' }],
    })
    expect(m.twitter).toMatchObject({ card: 'summary_large_image', images: ['https://cdn.exemple.test/cover.jpg'] })
    expect(m.alternates).toEqual({ canonical: '/formations/en-ligne/excel' })
  })

  it("sans couverture : pas d'image, petite carte", () => {
    for (const image of [null, undefined, '', '   ']) {
      const m = metadataPartage({ ...base, image })
      expect(m.openGraph).not.toHaveProperty('images')
      expect(m.twitter).toMatchObject({ card: 'summary' })
      expect(m.twitter).not.toHaveProperty('images')
    }
  })

  it('raccourcit une description trop longue', () => {
    const m = metadataPartage({ ...base, description: 'mot '.repeat(80) })
    const d = m.description as string
    expect(d.length).toBeLessThanOrEqual(200)
    expect(d.endsWith('…')).toBe(true)
  })
})
