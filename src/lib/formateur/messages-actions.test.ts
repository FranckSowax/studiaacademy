import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AccesFormateur } from './acces'
import { FausseBase } from './fausse-base.test-helper'

const AWA = '11111111-1111-4111-8111-111111111111'
const PAUL = '22222222-2222-4222-8222-222222222222'
const AUTRE = '33333333-3333-4333-8333-333333333333'

const ACCES_AWA: AccesFormateur = {
  userId: 'u-awa',
  formateur: true,
  fiche: { collaboratorId: AWA, nom: 'Awa Ndong', email: 'awa@exemple.test' },
}

const etat = {
  admin: true,
  acces: ACCES_AWA as AccesFormateur | null,
  debitOk: true,
  base: new FausseBase(),
}
const quota = vi.fn<(cle: string) => void>()
const whatsapp = vi.fn<(telephone: string, texte: string) => Promise<boolean>>(async () => true)

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('./acces', () => ({ lireAccesFormateur: async () => etat.acces }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => etat.base.client() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: (telephone: string, texte: string) => whatsapp(telephone, texte) }))
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { formateurMessagePerAuthor: { limit: 30, windowSeconds: 3600 } },
  consumeRateLimit: async (cle: string) => {
    quota(cle)
    return etat.debitOk
  },
}))

import {
  envoyerMessageAdmin,
  envoyerMessageFormateur,
  marquerMessagesLusAdmin,
  marquerMessagesLusFormateur,
} from './messages-actions'

const messages = () => etat.base.lignes('formateur_messages')
const notifications = () => etat.base.lignes('notifications')

beforeEach(() => {
  etat.admin = true
  etat.acces = ACCES_AWA
  etat.debitOk = true
  vi.stubEnv('STUDIA_TEAM_PHONE', '+24177000000')
  quota.mockClear()
  whatsapp.mockReset()
  whatsapp.mockResolvedValue(true)
  etat.base = new FausseBase({
    collaborators: [
      { id: AWA, full_name: 'Awa Ndong', email: 'awa@exemple.test', whatsapp_phone: null, role: 'formateur', is_active: true, user_id: 'u-awa' },
      { id: PAUL, full_name: 'Paul Obame', email: 'paul@exemple.test', whatsapp_phone: null, role: 'formateur', is_active: true, user_id: null },
    ],
    profiles: [],
    notifications: [],
    formateur_messages: [
      // Un autre fil, qui ne doit jamais être touché par Awa.
      { id: 'm-autre', collaborator_id: AUTRE, auteur: 'admin', corps: 'Pour quelqu’un d’autre', lu_le: null, created_at: '2026-11-30T10:00:00Z' },
    ],
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('refus', () => {
  it('un compte qui n’est pas formateur désigné ne lit ni n’écrit rien', async () => {
    for (const acces of [null, { userId: 'u-x', formateur: false, fiche: null }]) {
      etat.acces = acces
      expect(await envoyerMessageFormateur('Bonjour')).toEqual({ ok: false, error: 'Cet espace est réservé aux formateurs désignés.' })
      await marquerMessagesLusFormateur()
    }
    expect(etat.base.acces).toBe(0)
    expect(quota).not.toHaveBeenCalled()
  })
  it('un compte non admin est renvoyé avant tout accès à la base', async () => {
    etat.admin = false
    await expect(envoyerMessageAdmin(AWA, 'Bonjour')).rejects.toThrow('REDIRECTION')
    await expect(marquerMessagesLusAdmin(AWA)).rejects.toThrow('REDIRECTION')
    expect(etat.base.acces).toBe(0)
    expect(quota).not.toHaveBeenCalled()
  })
  it('un message vide ou trop long est refusé sans accès à la base', async () => {
    expect((await envoyerMessageFormateur('   ')).ok).toBe(false)
    expect((await envoyerMessageAdmin(AWA, 'a'.repeat(2001))).ok).toBe(false)
    expect(etat.base.acces).toBe(0)
  })
  it('au-delà de 30 messages par heure, l’envoi est refusé', async () => {
    etat.debitOk = false
    expect((await envoyerMessageFormateur('Bonjour')).ok).toBe(false)
    expect(quota).toHaveBeenCalledWith('formateur-message:u-awa')
    expect(messages()).toHaveLength(1)
  })
})

describe('le formateur écrit dans son propre fil', () => {
  it('le fil est celui de sa fiche, relue côté serveur', async () => {
    expect(await envoyerMessageFormateur('  Une question  ')).toEqual({ ok: true })
    expect(messages().at(-1)).toMatchObject({ collaborator_id: AWA, auteur: 'formateur', auteur_user_id: 'u-awa', corps: 'Une question' })
  })
  it('ouvrir son fil ne marque lus que les messages de l’administration dans SON fil', async () => {
    messages().push(
      { id: 'm1', collaborator_id: AWA, auteur: 'admin', corps: 'Bonjour', lu_le: null, created_at: '2026-12-01T08:00:00Z' },
      { id: 'm2', collaborator_id: AWA, auteur: 'formateur', corps: 'Merci', lu_le: null, created_at: '2026-12-01T08:05:00Z' },
    )
    await marquerMessagesLusFormateur()
    const lu = (id: string) => messages().find((m) => m.id === id)?.lu_le
    expect(lu('m1')).not.toBeNull()
    expect(lu('m2')).toBeNull()
    expect(lu('m-autre')).toBeNull()
  })
  it('ouvrir son fil marque aussi lues SES notifications « Nouveau message », pas les autres', async () => {
    notifications().push(
      { id: 'n1', user_id: 'u-awa', title: 'Nouveau message de Studia Academy', link: '/professeur/messages', is_read: false },
      { id: 'n2', user_id: 'u-awa', title: 'Paiement effectué : 30 000 FCFA', link: '/professeur/remuneration', is_read: false },
      { id: 'n3', user_id: 'u-autre', title: 'Nouveau message de Studia Academy', link: '/professeur/messages', is_read: false },
    )
    await marquerMessagesLusFormateur()
    const lue = (id: string) => notifications().find((n) => n.id === id)?.is_read
    expect(lue('n1')).toBe(true)
    expect(lue('n2')).toBe(false)
    expect(lue('n3')).toBe(false)
    // La notification lue ne bloque plus la suivante.
    expect(await envoyerMessageAdmin(AWA, 'Nouveau message.')).toEqual({ ok: true })
    expect(notifications().filter((n) => n.user_id === 'u-awa' && n.link === '/professeur/messages' && n.is_read === false)).toHaveLength(1)
  })
})

describe('WhatsApp à l’équipe', () => {
  it('au premier message non lu d’un fil seulement', async () => {
    await envoyerMessageFormateur('Premier')
    await envoyerMessageFormateur('Deuxième')
    expect(whatsapp).toHaveBeenCalledTimes(1)
    expect(whatsapp).toHaveBeenCalledWith('+24177000000', "Nouveau message de Awa Ndong dans l'espace formateur")

    await marquerMessagesLusAdmin(AWA)
    await envoyerMessageFormateur('Troisième, après lecture')
    expect(whatsapp).toHaveBeenCalledTimes(2)
  })
  it('un échec du WhatsApp n’empêche pas l’envoi', async () => {
    whatsapp.mockRejectedValue(new Error('WAHA injoignable'))
    expect(await envoyerMessageFormateur('Bonjour')).toEqual({ ok: true })
    expect(messages()).toHaveLength(2)
  })
  it('sans numéro d’équipe configuré, rien ne part et l’envoi réussit', async () => {
    vi.stubEnv('STUDIA_TEAM_PHONE', '')
    expect(await envoyerMessageFormateur('Bonjour')).toEqual({ ok: true })
    expect(whatsapp).not.toHaveBeenCalled()
  })
})

describe('l’admin écrit au formateur', () => {
  it('le message part et le formateur reçoit UNE notification tant qu’il ne l’a pas lue', async () => {
    expect(await envoyerMessageAdmin(AWA, 'Votre paiement est parti.')).toEqual({ ok: true })
    expect(await envoyerMessageAdmin(AWA, 'Et un second message.')).toEqual({ ok: true })
    expect(messages().filter((m) => m.collaborator_id === AWA && m.auteur === 'admin')).toHaveLength(2)
    expect(notifications()).toEqual([
      expect.objectContaining({ user_id: 'u-awa', title: 'Nouveau message de Studia Academy', link: '/professeur/messages' }),
    ])
    // Lue : le message suivant crée une nouvelle notification.
    notifications()[0].is_read = true
    await envoyerMessageAdmin(AWA, 'Troisième.')
    expect(notifications()).toHaveLength(2)
  })
  it('un formateur sans compte ne peut pas recevoir de message', async () => {
    expect(await envoyerMessageAdmin(PAUL, 'Bonjour')).toEqual({
      ok: false,
      error: 'Ce formateur n’a pas encore de compte : il ne pourrait pas lire votre message.',
    })
    expect(messages()).toHaveLength(1)
  })
  it('un formateur désactivé ne peut pas recevoir de message', async () => {
    etat.base.lignes('collaborators')[0].is_active = false
    expect(await envoyerMessageAdmin(AWA, 'Bonjour')).toEqual({
      ok: false,
      error: 'Ce formateur est désactivé : il ne pourrait pas lire votre message.',
    })
    expect(messages()).toHaveLength(1)
    expect(notifications()).toHaveLength(0)
  })
  it('fiche illisible : refus « indisponible », pas « introuvable », et rien n’est écrit', async () => {
    etat.base.erreurs.collaborators = { code: 'XX000' }
    expect(await envoyerMessageAdmin(AWA, 'Bonjour')).toEqual({
      ok: false,
      error: 'Ces informations sont momentanément indisponibles. Réessayez dans un instant.',
    })
    expect(messages()).toHaveLength(1)
  })
  it('un échec de notification n’empêche pas l’envoi', async () => {
    etat.base.erreurs.notifications = { code: 'XX000' }
    expect(await envoyerMessageAdmin(AWA, 'Bonjour')).toEqual({ ok: true })
    expect(messages()).toHaveLength(2)
  })
  it('ouvrir la fiche marque lus les messages du formateur, pas ceux de l’administration', async () => {
    messages().push(
      { id: 'f1', collaborator_id: AWA, auteur: 'formateur', corps: 'Question', lu_le: null, created_at: '2026-12-01T08:00:00Z' },
      { id: 'a1', collaborator_id: AWA, auteur: 'admin', corps: 'Réponse', lu_le: null, created_at: '2026-12-01T08:05:00Z' },
    )
    await marquerMessagesLusAdmin(AWA)
    expect(messages().find((m) => m.id === 'f1')?.lu_le).not.toBeNull()
    expect(messages().find((m) => m.id === 'a1')?.lu_le).toBeNull()
  })
})

describe('migration non appliquée', () => {
  it('demande d’appliquer la migration', async () => {
    etat.base.erreurs.formateur_messages = { code: 'PGRST205' }
    const attendu = { ok: false, error: expect.stringContaining('Appliquez la migration 20261219120000_formateur_remuneration_messages.sql') }
    expect(await envoyerMessageFormateur('Bonjour')).toEqual(attendu)
    expect(await envoyerMessageAdmin(AWA, 'Bonjour')).toEqual(attendu)
    expect(whatsapp).not.toHaveBeenCalled()
  })
})
