import { beforeEach, describe, expect, it, vi } from 'vitest'

const faux = vi.hoisted(() => ({
  sendTextToChat: vi.fn(),
  trouverAutreChat: vi.fn(),
  ingestMessage: vi.fn(),
  updates: [] as { valeurs: Record<string, unknown>; id: unknown }[],
  recherches: [] as unknown[],
  existante: null as { id: string; chat_id: string; name: string | null } | null,
  refusMiseAJour: false,
}))

vi.mock('@/lib/whatsapp', async (original) => ({
  ...(await original<typeof import('@/lib/whatsapp')>()),
  sendTextToChat: faux.sendTextToChat,
  trouverAutreChat: faux.trouverAutreChat,
}))
vi.mock('./ingest', () => ({ ingestMessage: faux.ingestMessage }))
vi.mock('@/lib/security/rate-limit', () => ({ consumeRateLimit: vi.fn(async () => true), RATE_LIMITS: {} }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        in: (_colonne: string, numeros: unknown) => {
          faux.recherches.push(numeros)
          const fin = { maybeSingle: async () => ({ data: faux.existante, error: null }) }
          return { order: () => ({ limit: () => fin }) }
        },
        eq: () => ({ maybeSingle: async () => ({ data: { id: 'conv-ancienne' }, error: null }) }),
      }),
      upsert: (ligne: { chat_id: string }) => ({
        select: () => ({ single: async () => ({ data: { id: 'conv-1', chat_id: ligne.chat_id }, error: null }) }),
      }),
      update: (valeurs: Record<string, unknown>) => ({
        eq: async (_colonne: string, id: unknown) => {
          faux.updates.push({ valeurs, id })
          return { error: faux.refusMiseAJour && 'chat_id' in valeurs ? { code: '23505' } : null }
        },
      }),
    }),
  }),
}))

import { WahaSendError } from '@/lib/whatsapp'
import { acknowledgeSiteRequest, sendSiteFollowUp } from './site-request'

const DEMANDE = { kind: 'formation', name: 'Marie Ndong', title: 'Clavier Express', details: 'Paiement : Mobile Money' } as const
const REFUS = new WahaSendError('Envoi refusé par WhatsApp (code 500)', 500)
const MESSAGE = { id: 'm1', fromMe: true, to: '24107670158@c.us', body: 'ok', timestamp: 1 }

describe('accusé d’une demande du site', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    faux.sendTextToChat.mockReset().mockResolvedValue(MESSAGE)
    faux.trouverAutreChat.mockReset().mockResolvedValue(null)
    faux.ingestMessage.mockReset().mockResolvedValue({ conversationId: 'conv-1', duplicate: false })
    faux.updates.length = 0
    faux.recherches.length = 0
    faux.existante = null
    faux.refusMiseAJour = false
  })

  it('numéro accepté : un seul envoi, aucune note dans le fil', async () => {
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toEqual({ sent: true, conversationId: 'conv-1' })
    expect(faux.sendTextToChat).toHaveBeenCalledTimes(1)
    expect(faux.ingestMessage.mock.calls.every(([m]) => m.fromMe)).toBe(true)
  })

  it('retrouve le fil d’un client connu sous l’ancienne écriture de son numéro', async () => {
    faux.existante = { id: 'conv-connue', chat_id: '24107670158@c.us', name: 'Marie' }
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toEqual({ sent: true, conversationId: 'conv-connue' })
    expect(faux.recherches[0]).toEqual(['24177670158', '24107670158'])
    expect(faux.sendTextToChat.mock.calls[0]![0]).toBe('24107670158@c.us')
  })

  it('numéro refusé : l’accusé repart à l’adresse connue de WhatsApp et la conversation la suit', async () => {
    faux.sendTextToChat.mockRejectedValueOnce(REFUS)
    faux.trouverAutreChat.mockResolvedValue({ chatId: '24107670158@c.us', phone: '24107670158' })
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toEqual({ sent: true, conversationId: 'conv-1' })
    expect(faux.sendTextToChat.mock.calls.map(([chat]) => chat)).toEqual(['24177670158@c.us', '24107670158@c.us'])
    expect(faux.updates[0]).toEqual({ valeurs: { chat_id: '24107670158@c.us', phone: '24107670158' }, id: 'conv-1' })
  })

  it('si ce compte a déjà son fil, c’est lui qui est rouvert', async () => {
    faux.refusMiseAJour = true
    faux.sendTextToChat.mockRejectedValueOnce(REFUS)
    faux.trouverAutreChat.mockResolvedValue({ chatId: '24107670158@c.us', phone: '24107670158' })
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toEqual({ sent: true, conversationId: 'conv-ancienne' })
    expect(faux.updates.at(-1)).toEqual({ valeurs: { status: 'open' }, id: 'conv-ancienne' })
  })

  it('aucun compte WhatsApp : la demande s’inscrit dans le fil, comme un message du client', async () => {
    faux.sendTextToChat.mockRejectedValue(REFUS)
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toEqual({
      sent: false,
      reason: 'envoi impossible',
      inscrite: true,
    })
    const note = faux.ingestMessage.mock.calls[0]![0]
    expect(note).toMatchObject({ chatId: '24177670158@c.us', fromMe: false, senderName: 'Marie Ndong' })
    expect(note.text).toContain('Clavier Express')
    expect(note.text).toContain('Paiement : Mobile Money')
    expect(note.text).toContain('n’a rien reçu')
  })

  it('délai dépassé : pas de second envoi, la demande est tout de même inscrite', async () => {
    faux.sendTextToChat.mockRejectedValue(new WahaSendError('Service WhatsApp injoignable', null))
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toMatchObject({ sent: false, inscrite: true })
    expect(faux.sendTextToChat).toHaveBeenCalledTimes(1)
    expect(faux.trouverAutreChat).not.toHaveBeenCalled()
  })

  it('base en panne : la demande n’est pas annoncée comme inscrite', async () => {
    faux.sendTextToChat.mockRejectedValue(REFUS)
    faux.ingestMessage.mockRejectedValue(new Error('insertion'))
    expect(await acknowledgeSiteRequest('077 67 01 58', DEMANDE)).toMatchObject({ sent: false, inscrite: false })
  })

  it('message de suivi : même repli, sans note en cas d’échec', async () => {
    faux.sendTextToChat.mockRejectedValue(REFUS)
    const r = await sendSiteFollowUp('077 67 01 58', DEMANDE, 'Votre dossier', { id: 'site', name: 'Site' })
    expect(r).toEqual({ sent: false, reason: 'envoi impossible' })
    expect(faux.trouverAutreChat).toHaveBeenCalledTimes(1)
    expect(faux.ingestMessage).not.toHaveBeenCalled()
  })
})
