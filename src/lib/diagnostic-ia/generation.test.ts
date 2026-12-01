import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const appel = vi.fn()
vi.mock('@/lib/ai/openrouter', () => ({
  openRouterChat: (o: unknown) => appel(o),
  OpenRouterError: class extends Error {},
}))

import { construireMessages, genererCatalogue, modeleDiagnostic } from './generation'
import { packGenerique } from './pack-generique'
import type { Fiche } from './fiche'

const FICHE: Fiche = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie et embouteillage', ville: 'Libreville',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: 'GMAO',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const SORTIE = JSON.stringify(packGenerique(FICHE.departements))

beforeEach(() => {
  appel.mockReset()
  vi.stubEnv('OPENROUTER_API_KEY', 'cle-de-test')
})
afterEach(() => vi.unstubAllEnvs())

describe('construireMessages', () => {
  it('décrit le secteur et les départements sans nom ni contact', () => {
    const texte = construireMessages(FICHE, 'Industrie et BTP').map((m) => m.content).join('\n')
    expect(texte).toContain('Brasserie et embouteillage')
    expect(texte).toContain('"id":"maint"')
    expect(texte).not.toContain('Brasserie du Nord')
    expect(texte).not.toContain('awa@exemple.ga')
    expect(texte).not.toContain('Awa')
    expect(texte).not.toContain('24107123456')
  })
})

describe('modeleDiagnostic', () => {
  it('lit DIAGNOSTIC_GENERATION_MODEL, sinon le modèle de l’analyse entreprise', () => {
    expect(modeleDiagnostic()).toBe('z-ai/glm-5.3-flash')
    vi.stubEnv('DIAGNOSTIC_GENERATION_MODEL', 'fournisseur/modele')
    expect(modeleDiagnostic()).toBe('fournisseur/modele')
  })
})

describe('genererCatalogue', () => {
  it('renvoie le catalogue, ses défauts et la trace de l’appel', async () => {
    appel.mockResolvedValue({ content: SORTIE, usage: { promptTokens: 900, completionTokens: 1200 }, cost: 0.0042, finishReason: 'stop' })
    const r = await genererCatalogue(FICHE, 'Industrie et BTP')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.defauts).toEqual([])
    expect(r.catalogue.taches.length).toBe(8)
    expect(r.trace).toEqual({ modele: 'z-ai/glm-5.3-flash', jetonsEntree: 900, jetonsSortie: 1200, cout: 0.0042 })
    expect(appel.mock.calls[0][0]).toMatchObject({ jsonObject: true })
  })
  it('garde un catalogue fautif avec la liste de ses défauts', async () => {
    const fautif = JSON.parse(SORTIE)
    fautif.taches[3].label = 'Générer les comptes rendus'
    appel.mockResolvedValue({ content: JSON.stringify(fautif), usage: null, cost: null, finishReason: 'stop' })
    const r = await genererCatalogue(FICHE, 'Industrie et BTP')
    expect(r.ok && r.defauts.length).toBe(1)
  })
  it('retire les départements inventés par le modèle', async () => {
    const invente = JSON.parse(SORTIE)
    invente.taches[3].d = ['maint', 'fabrication']
    appel.mockResolvedValue({ content: JSON.stringify(invente), usage: null, cost: null, finishReason: 'stop' })
    const r = await genererCatalogue(FICHE, 'Industrie et BTP')
    expect(r.ok && r.catalogue.taches[3].d).toEqual(['maint'])
  })
  it('échoue proprement sur une sortie illisible, hors forme ou une panne', async () => {
    appel.mockResolvedValueOnce({ content: 'désolé', usage: null, cost: null, finishReason: 'stop' })
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'Le modèle a renvoyé une réponse illisible.' })
    appel.mockResolvedValueOnce({ content: '{"taches":[]}', usage: null, cost: null, finishReason: 'stop' })
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'Le modèle a renvoyé un catalogue incomplet.' })
    appel.mockRejectedValueOnce(new Error('réseau'))
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
  })
  it('refuse sans clé', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '')
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'La génération par modèle n’est pas configurée.' })
    expect(appel).not.toHaveBeenCalled()
  })
})
