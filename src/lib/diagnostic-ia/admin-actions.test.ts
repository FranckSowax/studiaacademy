import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from './pack-generique'

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const FICHE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE = packGenerique(FICHE.departements as never)
const TRACE = { modele: 'm', jetonsEntree: 1, jetonsSortie: 2, cout: 0.01 }
const PERIMEE = () => new Date(Date.now() - 6 * 60_000).toISOString()

const etat = {
  admin: true,
  debitOk: true,
  /** Statut de la ligne au moment où le plafond est consommé : prouve l'ordre verrou → plafond. */
  statutAuDebit: null as unknown,
  ligne: null as Record<string, unknown> | null,
  majs: [] as Record<string, unknown>[],
  /** Nombre d'accès à la base (lectures et écritures). */
  acces: 0,
  /** Sur commande : fait échouer les écritures dont les valeurs correspondent. */
  echecMaj: null as ((valeurs: Record<string, unknown>) => boolean) | null,
  horloge: 0,
  /** Codes publics tirés, dans l'ordre. */
  codes: [] as string[],
  /** Sur commande : fait échouer une fois l'écriture qui pose un code (collision d'unicité). */
  erreurCode: null as { code: string } | null,
  /** Joué après une lecture de la ligne : simule une écriture concurrente entre lecture et écriture. */
  apresLecture: null as (() => void) | null,
}
const generer = vi.fn()
const envois = {
  email: vi.fn<(...a: unknown[]) => Promise<boolean>>(async () => true),
  whatsapp: vi.fn<(...a: unknown[]) => Promise<boolean>>(async () => true),
}

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({
  plafondGenerationDiagnostic: () => ({ limit: 20, windowSeconds: 86_400 }),
  consumeRateLimit: async () => {
    etat.statutAuDebit = etat.ligne?.statut ?? null
    return etat.debitOk
  },
}))
vi.mock('./generation', () => ({ genererCatalogue: (...a: unknown[]) => generer(...a) }))
vi.mock('@/lib/email/send', () => ({ sendEmail: (...a: unknown[]) => envois.email(...a), isEmailConfigured: () => true }))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: (...a: unknown[]) => envois.whatsapp(...a) }))
vi.mock('./code', () => ({ genererCode: () => etat.codes.shift() ?? 'zzzzzzzz' }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from() {
      etat.acces++
      let maj: Record<string, unknown> | null = null
      const filtres: Record<string, unknown> = {}
      const correspond = () =>
        etat.ligne !== null &&
        Object.entries(filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(etat.ligne![c]) : etat.ligne![c] === v))
      const requete = {
        select: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        in: (c: string, v: unknown[]) => ((filtres[c] = v), requete),
        update: (v: Record<string, unknown>) => ((maj = v), requete),
        maybeSingle: async () => {
          const data = correspond() ? etat.ligne : null
          etat.apresLecture?.()
          return { data, error: null }
        },
        then: (ok: (r: { data: unknown; error: { code: string } | null }) => unknown) => {
          if (maj && etat.echecMaj?.(maj)) return ok({ data: null, error: { code: 'XX000' } })
          if (maj && 'code' in maj && etat.erreurCode) {
            const erreur = etat.erreurCode
            etat.erreurCode = null
            return ok({ data: null, error: erreur })
          }
          if (maj && correspond()) {
            etat.majs.push(maj)
            // Comme le déclencheur en base : toute écriture change updated_at.
            etat.ligne = { ...etat.ligne!, ...maj, updated_at: new Date(Date.now() + ++etat.horloge).toISOString() }
            return ok({ data: [{ id: ID }], error: null })
          }
          return ok({ data: [], error: null })
        },
      }
      return requete
    },
  }),
}))

import {
  cloreDiagnostic, enregistrerCatalogue, genererDiagnostic, publierDiagnostic, refuserDiagnostic, utiliserPackGenerique,
} from './admin-actions'

beforeEach(() => {
  etat.admin = true
  etat.debitOk = true
  etat.statutAuDebit = null
  etat.ligne = { id: ID, statut: 'demande', fiche: FICHE, config: null, updated_at: new Date().toISOString() }
  etat.majs = []
  etat.acces = 0
  etat.echecMaj = null
  etat.horloge = 0
  etat.codes = ['k7m2xq9d']
  etat.erreurCode = null
  etat.apresLecture = null
  generer.mockReset()
  envois.email.mockClear()
  envois.whatsapp.mockClear()
})

describe('genererDiagnostic', () => {
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(genererDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    expect(generer).not.toHaveBeenCalled()
    expect(etat.acces).toBe(0)
  })
  it('refuse un identifiant invalide et une demande introuvable', async () => {
    expect(await genererDiagnostic('x')).toEqual({ ok: false, error: 'Demande introuvable.' })
    etat.ligne = null
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Demande introuvable.' })
  })
  it('pose le verrou avant de consommer le plafond, et le relâche si le plafond est atteint', async () => {
    etat.debitOk = false
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Plafond de générations atteint pour aujourd’hui.' })
    expect(generer).not.toHaveBeenCalled()
    expect(etat.statutAuDebit).toBe('generation')
    expect(etat.ligne!.statut).toBe('demande')
  })
  it('relâche le verrou vers « a_valider » quand le plafond refuse une régénération', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    etat.debitOk = false
    expect((await genererDiagnostic(ID)).ok).toBe(false)
    expect(etat.ligne!.statut).toBe('a_valider')
    expect(etat.ligne!.config).toEqual(CATALOGUE)
  })
  it('ne consomme pas le plafond quand le verrou est déjà pris', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation' }
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Une génération est déjà en cours.' })
    expect(etat.statutAuDebit).toBeNull()
  })
  it('refuse une demande publiée, close ou refusée', async () => {
    for (const statut of ['publie', 'clos', 'refuse']) {
      etat.ligne = { ...etat.ligne!, statut }
      expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Cette demande ne peut plus être générée.' })
    }
  })
  it('reprend une génération restée bloquée plus de cinq minutes', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation', updated_at: PERIMEE() }
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: [], trace: TRACE })
    expect((await genererDiagnostic(ID)).ok).toBe(true)
  })
  it('ne laisse passer qu’une seule de deux reprises concurrentes', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation', updated_at: PERIMEE() }
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: [], trace: TRACE })
    const resultats = await Promise.all([genererDiagnostic(ID), genererDiagnostic(ID)])
    expect(resultats.filter((r) => r.ok)).toHaveLength(1)
    expect(resultats.find((r) => !r.ok)).toEqual({ ok: false, error: 'Une génération est déjà en cours.' })
    expect(generer).toHaveBeenCalledTimes(1)
  })
  it('enregistre le catalogue, ses défauts et la trace', async () => {
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: ['un défaut'], trace: { modele: 'm', jetonsEntree: 900, jetonsSortie: 1200, cout: 0.004 } })
    expect(await genererDiagnostic(ID)).toEqual({ ok: true, defauts: ['un défaut'] })
    expect(etat.majs[0]).toMatchObject({ statut: 'generation' })
    expect(etat.majs[1]).toMatchObject({
      statut: 'a_valider', config: CATALOGUE, defauts: ['un défaut'], origine_config: 'modele',
      modele: 'm', jetons_entree: 900, jetons_sortie: 1200, cout: 0.004, erreur: null,
    })
  })
  it('revient à « demande » avec le message quand le modèle échoue', async () => {
    generer.mockResolvedValue({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect(etat.majs[1]).toMatchObject({ statut: 'demande', erreur: 'Le modèle est indisponible pour le moment.' })
  })
  it('revient à « a_valider » quand une régénération échoue : le catalogue relu reste éditable', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    generer.mockResolvedValue({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect((await genererDiagnostic(ID)).ok).toBe(false)
    expect(etat.ligne).toMatchObject({ statut: 'a_valider', config: CATALOGUE, erreur: 'Le modèle est indisponible pour le moment.' })
  })
  it('revient à « a_valider » quand la reprise d’une génération périmée échoue sur un catalogue existant', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation', config: CATALOGUE, updated_at: PERIMEE() }
    generer.mockResolvedValue({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect((await genererDiagnostic(ID)).ok).toBe(false)
    expect(etat.ligne!.statut).toBe('a_valider')
  })
  it('signale un catalogue généré mais non enregistré, et remet le statut de départ', async () => {
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: [], trace: TRACE })
    etat.echecMaj = (v) => 'config' in v
    expect(await genererDiagnostic(ID)).toEqual({
      ok: false, error: 'Le catalogue a été généré mais n’a pas pu être enregistré. Réessayez.',
    })
    expect(etat.ligne!.statut).toBe('demande')
    expect(etat.ligne!.config).toBeNull()
  })
})

describe('utiliserPackGenerique', () => {
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(utiliserPackGenerique(ID)).rejects.toThrow('REDIRECTION')
    expect(etat.acces).toBe(0)
  })
  it('pose le pack sans appeler le modèle', async () => {
    expect(await utiliserPackGenerique(ID)).toEqual({ ok: true, defauts: [] })
    expect(generer).not.toHaveBeenCalled()
    expect(etat.majs[0]).toMatchObject({ statut: 'a_valider', origine_config: 'pack', defauts: [] })
  })
  it('refuse pendant une génération récente, accepte une génération périmée', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation' }
    expect(await utiliserPackGenerique(ID)).toEqual({ ok: false, error: 'Une génération est déjà en cours.' })
    etat.ligne = { ...etat.ligne!, updated_at: PERIMEE() }
    expect(await utiliserPackGenerique(ID)).toEqual({ ok: true, defauts: [] })
    expect(etat.ligne!.statut).toBe('a_valider')
  })
  it('ne laisse passer qu’une seule de deux reprises concurrentes', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation', updated_at: PERIMEE() }
    const resultats = await Promise.all([utiliserPackGenerique(ID), utiliserPackGenerique(ID)])
    expect(resultats.filter((r) => r.ok)).toHaveLength(1)
    expect(etat.majs).toHaveLength(1)
  })
  it('signale un échec d’écriture', async () => {
    etat.echecMaj = () => true
    expect(await utiliserPackGenerique(ID)).toEqual({ ok: false, error: 'Enregistrement impossible. Rechargez la page.' })
    expect(etat.ligne!.statut).toBe('demande')
  })
})

describe('enregistrerCatalogue', () => {
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(enregistrerCatalogue(ID, CATALOGUE)).rejects.toThrow('REDIRECTION')
    expect(etat.acces).toBe(0)
  })
  it('enregistre une correction et recalcule les défauts', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    const corrige = { ...CATALOGUE, taches: CATALOGUE.taches.slice(0, 5) }
    const r = await enregistrerCatalogue(ID, corrige)
    expect(r.ok && r.defauts).toEqual(['« Maintenance » a 5 tâches visibles : il en faut entre 6 et 12.'])
  })
  it('refuse une forme invalide et une demande qui n’est pas en relecture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    expect(await enregistrerCatalogue(ID, { taches: [] })).toEqual({ ok: false, error: 'Catalogue invalide.' })
    etat.ligne = { ...etat.ligne!, statut: 'demande' }
    expect(await enregistrerCatalogue(ID, CATALOGUE)).toEqual({ ok: false, error: 'Cette demande n’est pas en relecture.' })
  })
  it('signale un échec d’écriture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    etat.echecMaj = () => true
    expect(await enregistrerCatalogue(ID, CATALOGUE)).toEqual({ ok: false, error: 'Enregistrement impossible. Rechargez la page.' })
  })
})

describe('refuserDiagnostic', () => {
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(refuserDiagnostic(ID, 'Demande en double')).rejects.toThrow('REDIRECTION')
    expect(etat.acces).toBe(0)
  })
  it('exige un motif et enregistre le refus', async () => {
    expect(await refuserDiagnostic(ID, '  ')).toEqual({ ok: false, error: 'Indiquez le motif du refus.' })
    expect(await refuserDiagnostic(ID, 'Demande en double')).toEqual({ ok: true })
    expect(etat.majs[0]).toMatchObject({ statut: 'refuse', motif_refus: 'Demande en double' })
  })
  it('refuse pendant une génération récente, accepte une génération périmée', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation' }
    expect(await refuserDiagnostic(ID, 'Hors périmètre')).toEqual({ ok: false, error: 'Cette demande ne peut plus être refusée.' })
    etat.ligne = { ...etat.ligne!, updated_at: PERIMEE() }
    expect(await refuserDiagnostic(ID, 'Hors périmètre')).toEqual({ ok: true })
    expect(etat.ligne!.statut).toBe('refuse')
  })
  it('ne refuse pas une demande publiée, et signale un échec d’écriture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'publie' }
    expect(await refuserDiagnostic(ID, 'Trop tard')).toEqual({ ok: false, error: 'Cette demande ne peut plus être refusée.' })
    etat.ligne = { ...etat.ligne!, statut: 'demande' }
    etat.echecMaj = () => true
    expect(await refuserDiagnostic(ID, 'Trop tard')).toEqual({ ok: false, error: 'Cette demande ne peut plus être refusée.' })
  })
})

describe('publierDiagnostic', () => {
  const MESSAGE_CHANGE = 'Le catalogue a changé depuis l’ouverture de la page. Rechargez-la avant de publier.'
  /** Publie depuis un écran à jour : il passe le `updated_at` de la ligne telle qu'elle est en base. */
  const publier = () => publierDiagnostic(ID, etat.ligne?.updated_at as string)

  beforeEach(() => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
  })
  it('refuse si un autre admin a enregistré depuis l’ouverture de la page : rien n’est publié', async () => {
    const aLOuverture = etat.ligne!.updated_at as string
    // Un autre admin enregistre une correction : le catalogue et `updated_at` changent.
    etat.ligne = { ...etat.ligne!, config: { ...CATALOGUE, accroche: 'Une autre phrase d’accueil, enregistrée entre-temps.' }, updated_at: new Date(Date.now() + 60_000).toISOString() }
    expect(await publierDiagnostic(ID, aLOuverture)).toEqual({ ok: false, error: MESSAGE_CHANGE })
    expect(etat.majs).toEqual([])
    expect(etat.ligne!.statut).toBe('a_valider')
    expect(etat.ligne!.code).toBeUndefined()
    expect(envois.email).not.toHaveBeenCalled()
    expect(envois.whatsapp).not.toHaveBeenCalled()
  })
  it('refuse sans version de la page, ou avec une version qui n’est pas un texte', async () => {
    for (const version of [undefined, null, '', 42]) {
      expect(await publierDiagnostic(ID, version as never)).toEqual({ ok: false, error: MESSAGE_CHANGE })
    }
    expect(etat.majs).toEqual([])
  })
  it('ne publie pas si l’enregistrement d’un autre admin tombe entre la lecture et l’écriture', async () => {
    const aLOuverture = etat.ligne!.updated_at as string
    etat.apresLecture = () => {
      etat.apresLecture = null
      etat.ligne = { ...etat.ligne!, updated_at: new Date(Date.now() + 60_000).toISOString() }
    }
    expect(await publierDiagnostic(ID, aLOuverture)).toEqual({ ok: false, error: 'Publication impossible. Rechargez la page.' })
    expect(etat.majs).toEqual([])
    expect(etat.ligne!.statut).toBe('a_valider')
    expect(envois.email).not.toHaveBeenCalled()
  })
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(publier()).rejects.toThrow('REDIRECTION')
    expect(etat.acces).toBe(0)
    expect(envois.email).not.toHaveBeenCalled()
    expect(envois.whatsapp).not.toHaveBeenCalled()
  })
  it('refuse une demande qui n’est pas en relecture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'demande' }
    expect(await publier()).toEqual({ ok: false, error: 'Cette demande n’est pas en relecture.' })
  })
  it('refuse un catalogue qui garde des défauts, recalculés au moment de publier', async () => {
    etat.ligne = { ...etat.ligne!, config: { ...CATALOGUE, taches: CATALOGUE.taches.slice(0, 5) }, defauts: [] }
    expect(await publier()).toEqual({ ok: false, error: 'Corrigez les points signalés avant de publier.' })
    expect(etat.majs).toEqual([])
  })
  it('pose le code, passe à « publie » et prévient le gérant', async () => {
    const r = await publier()
    expect(r).toEqual({ ok: true, code: 'k7m2xq9d', notifie: { email: true, whatsapp: true } })
    expect(etat.majs[0]).toMatchObject({ statut: 'publie', code: 'k7m2xq9d', defauts: [] })
    expect(etat.majs[0].publie_le).toEqual(expect.any(String))
    expect(envois.email.mock.calls[0][0]).toMatchObject({ to: 'awa@exemple.ga' })
    expect(envois.whatsapp.mock.calls[0][0]).toBe('+24107123456')
  })
  it('n’écrit pas au prospect d’un diagnostic créé par l’équipe : le lien est publié, sans message', async () => {
    etat.ligne = { ...etat.ligne!, demandeur_id: null }
    const r = await publier()
    expect(r).toEqual({ ok: true, code: 'k7m2xq9d', notifie: { email: false, whatsapp: false }, prospection: true })
    expect(etat.majs[0]).toMatchObject({ statut: 'publie', code: 'k7m2xq9d' })
    expect(envois.email).not.toHaveBeenCalled()
    expect(envois.whatsapp).not.toHaveBeenCalled()
  })
  it('tire un autre code si le premier est déjà pris', async () => {
    etat.codes = ['aaaaaaaa', 'bbbbbbbb']
    etat.erreurCode = { code: '23505' }
    expect(await publier()).toMatchObject({ ok: true, code: 'bbbbbbbb' })
  })
  it('reste publié même si les messages échouent', async () => {
    envois.email.mockResolvedValueOnce(false)
    envois.whatsapp.mockRejectedValueOnce(new Error('panne'))
    expect(await publier()).toEqual({ ok: true, code: 'k7m2xq9d', notifie: { email: false, whatsapp: false } })
  })
})

describe('cloreDiagnostic', () => {
  it('refuse un non-admin, clôt un questionnaire publié et rien d’autre', async () => {
    etat.admin = false
    await expect(cloreDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    expect(etat.acces).toBe(0)
    etat.admin = true
    expect(await cloreDiagnostic(ID)).toEqual({ ok: false, error: 'Seul un questionnaire publié peut être clos.' })
    etat.ligne = { ...etat.ligne!, statut: 'publie' }
    expect(await cloreDiagnostic(ID)).toEqual({ ok: true })
    expect(etat.majs.at(-1)).toMatchObject({ statut: 'clos' })
  })
})
