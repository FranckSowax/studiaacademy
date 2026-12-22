import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))

import { jadeChat } from './model'

describe('Jade — modèle', () => {
  const fetchMock = vi.fn()
  const body = () => JSON.parse(fetchMock.mock.calls[0][1].body)
  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: '{"action":"none"}' } }] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key')
    vi.stubEnv('JADE_MODEL', '')
    vi.stubEnv('INBOX_COPILOT_MODEL', 'fournisseur/copilote')
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('appelle Claude Sonnet, pas le modèle du copilote, sans paramètre que Sonnet refuse', async () => {
    const res = await jadeChat([{ role: 'user', content: 'Bonjour' }])
    expect(body().model).toBe('anthropic/claude-sonnet-5.6')
    expect(body().reasoning).toEqual({ effort: 'low', exclude: true })
    expect(body()).not.toHaveProperty('temperature')
    expect(res.content).toBe('{"action":"none"}')
  })

  it('JADE_MODEL remplace le modèle', async () => {
    vi.stubEnv('JADE_MODEL', 'fournisseur/autre')
    await jadeChat([{ role: 'user', content: 'Bonjour' }])
    expect(body().model).toBe('fournisseur/autre')
  })

  it('sans clé OpenRouter : refus avant tout appel', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '')
    await expect(jadeChat([{ role: 'user', content: 'Bonjour' }])).rejects.toThrow('OPENROUTER_API_KEY')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
