import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const envoi = vi.hoisted(() => ({ sendSiteFollowUp: vi.fn() }))
vi.mock('@/lib/inbox/site-request', () => envoi)

import { enregistrerVerifications, passerAlertesConcours } from './alertes'
import { attendDate, dateAnnoncable, messageDatePubliee, noteSansVerification, VerificationSchema } from './alertes-regles'

const JOUR = '2026-12-31'
const MIDI = new Date('2026-12-31T11:00:00Z')
const sansDate = { statut: 'a_confirmer' as const, date_ouverture: null, date_limite: null, date_epreuve: null }
const datee = { ...sansDate, statut: 'prevu' as const, date_ouverture: '2027-01-18', fiabilite: 'officiel' as const }

describe('attendDate', () => {
  it('ne retient que les fiches à venir sans date', () => {
    expect(attendDate(sansDate, JOUR)).toBe(true)
    expect(attendDate({ ...sansDate, statut: 'prevu' }, JOUR)).toBe(true)
    for (const statut of ['permanent', 'clos', 'ouvert'] as const) expect(attendDate({ ...sansDate, statut }, JOUR)).toBe(false)
    expect(attendDate(datee, JOUR)).toBe(false)
  })
})

describe('dateAnnoncable', () => {
  it('n’annonce qu’une date officielle, à venir et confirmée', () => {
    expect(dateAnnoncable(datee, JOUR)).toBe(true)
    expect(dateAnnoncable({ ...datee, fiabilite: 'secondaire' }, JOUR)).toBe(false)
    expect(dateAnnoncable({ ...datee, statut: 'a_confirmer' }, JOUR)).toBe(false)
    expect(dateAnnoncable({ ...datee, date_ouverture: null }, JOUR)).toBe(false)
    expect(dateAnnoncable({ ...datee, statut: 'ouvert', date_limite: '2026-12-01' }, JOUR)).toBe(false)
  })
})

describe('noteSansVerification', () => {
  it('retire la date figée et garde le reste', () => {
    expect(noteSansVerification("L'avis n'est pas encore publié (vérifié le 21/12/2026). Préparez-vous dès maintenant.")).toBe(
      "L'avis n'est pas encore publié. Préparez-vous dès maintenant.",
    )
    expect(noteSansVerification('Avis publiés au fil de l’eau (site officiel).')).toBe('Avis publiés au fil de l’eau (site officiel).')
    expect(noteSansVerification('(vérifiée le 21 décembre 2026)')).toBeNull()
    expect(noteSansVerification(null)).toBeNull()
  })
})

describe('messageDatePubliee', () => {
  it('donne les dates connues et le lien de la fiche', () => {
    const c = { intitule: 'ENA Gabon', slug: 'ena', date_ouverture: '2026-12-20', date_limite: '2027-02-01', date_epreuve: null }
    const m = messageDatePubliee(c, 'Marie Ndong', JOUR, 'https://www.studia.academy/')
    expect(m).toContain('Bonjour Marie')
    expect(m).toContain('Inscriptions ouvertes depuis le 20 décembre 2026')
    expect(m).toContain('Clôture des inscriptions : 1 février 2027')
    expect(m).toContain('https://www.studia.academy/concours/ena')
    expect(m).not.toContain('Épreuve')
    expect(messageDatePubliee({ ...c, date_ouverture: '2027-01-18' }, null, JOUR, 'x')).toContain('Ouverture des inscriptions : 18 janvier 2027')
  })
})

describe('VerificationSchema', () => {
  it('exige une fiche, et un statut et une source avec une date', () => {
    expect(VerificationSchema.safeParse({ ref_agent: 'CC-014' }).success).toBe(true)
    expect(VerificationSchema.safeParse({}).success).toBe(false)
    expect(VerificationSchema.safeParse({ ref_agent: 'CC-014', date_limite: '2027-02-01' }).success).toBe(false)
    expect(VerificationSchema.safeParse({ ref_agent: 'CC-014', date_limite: '2027-02-01', statut: 'ouvert', fiabilite: 'officiel' }).success).toBe(true)
    expect(VerificationSchema.safeParse({ ref_agent: 'CC-014', publie: true }).success).toBe(false)
  })
})

/** Base factice : une réponse par table et par geste, et la liste des écritures. */
function base(lectures: Record<string, unknown[]>, pris = true) {
  const ecrits: Array<{ table: string; valeurs: Record<string, unknown>; filtres: unknown[] }> = []
  const from = (table: string) => {
    let ecrit: (typeof ecrits)[number] | null = null
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'lt', 'order', 'limit']) {
      q[m] = (...a: unknown[]) => {
        ecrit?.filtres.push(a)
        return q
      }
    }
    q.update = (valeurs: Record<string, unknown>) => {
      ecrit = { table, valeurs, filtres: [] }
      ecrits.push(ecrit)
      return q
    }
    q.then = (ok: (r: unknown) => unknown) => ok({ data: ecrit ? (pris ? [{ id: 'f1' }] : []) : (lectures[table] ?? []), error: null })
    return q
  }
  return { db: { from } as unknown as SupabaseClient, ecrits }
}

describe('enregistrerVerifications', () => {
  it('n’écrit que les champs envoyés et la date du jour', async () => {
    const { db, ecrits } = base({})
    const r = await enregistrerVerifications(db, [{ ref_agent: 'CC-014' }, { ref_agent: 'faux' }], MIDI)
    expect(r.verifiees).toEqual(['f1'])
    expect(r.refusees).toHaveLength(1)
    expect(ecrits).toHaveLength(1)
    expect(ecrits[0]!.valeurs).toEqual({ date_verif: JOUR, updated_at: MIDI.toISOString() })
  })
})

describe('passerAlertesConcours', () => {
  const fiche = { ...datee, id: 'c1', slug: 'ena', intitule: 'ENA Gabon' }
  const alerte = { id: 'a1', concours_id: 'c1', user_id: 'u1', telephone: '24177123456' }
  const lectures = { concours: [fiche], concours_alertes: [alerte], profiles: [{ id: 'u1', full_name: 'Marie Ndong' }] }
  const statuts = (e: ReturnType<typeof base>['ecrits']) => e.slice(1).map((x) => x.valeurs.statut)
  beforeEach(() => envoi.sendSiteFollowUp.mockReset().mockResolvedValue({ sent: true, conversationId: 'x' }))

  it('envoie une fois et marque l’alerte envoyée', async () => {
    const { db, ecrits } = base(lectures)
    expect(await passerAlertesConcours(db, MIDI, 0)).toEqual({ envoyees: 1, echecs: 0 })
    expect(envoi.sendSiteFollowUp.mock.calls[0]![0]).toBe('24177123456')
    expect(envoi.sendSiteFollowUp.mock.calls[0]![2]).toContain('Bonjour Marie')
    expect(statuts(ecrits)).toEqual(['envoi', 'envoyee'])
  })
  it('n’envoie rien la nuit, ni sans date officielle, ni si l’alerte est déjà prise', async () => {
    await passerAlertesConcours(base(lectures).db, new Date('2026-12-31T22:00:00Z'), 0)
    await passerAlertesConcours(base({ ...lectures, concours: [{ ...fiche, fiabilite: 'secondaire' }] }).db, MIDI, 0)
    await passerAlertesConcours(base(lectures, false).db, MIDI, 0)
    expect(envoi.sendSiteFollowUp).not.toHaveBeenCalled()
  })
  it('garde en file un quota atteint, et signale un échec', async () => {
    envoi.sendSiteFollowUp.mockResolvedValueOnce({ sent: false, reason: 'quota atteint' }).mockResolvedValueOnce({ sent: false, reason: 'envoi impossible' })
    const a = base(lectures)
    expect(await passerAlertesConcours(a.db, MIDI, 0)).toEqual({ envoyees: 0, echecs: 0 })
    expect(statuts(a.ecrits)).toEqual(['envoi', 'en_attente'])
    const b = base(lectures)
    expect(await passerAlertesConcours(b.db, MIDI, 0)).toEqual({ envoyees: 0, echecs: 1 })
    expect(statuts(b.ecrits)).toEqual(['envoi', 'echec'])
  })
})
