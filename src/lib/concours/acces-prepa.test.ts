import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { lireEtapesPayees, ouvrirAccesApresPaiement, reclamerPrepasPayees } from './acces-prepa'

type Ligne = Record<string, unknown>

/** Faux client Supabase : rejoue des réponses par table et note les écritures et filtres. */
function fauxClient(tables: { demandes: Ligne[]; inscription?: Ligne | null }) {
  const ecritures: Array<{ table: string; op: string; valeur: unknown }> = []
  const filtres: string[] = []
  const from = (table: string) => {
    let op = 'select'
    const q: Record<string, unknown> = {}
    const chaine = new Proxy(q, {
      get(_, cle: string) {
        if (cle === 'then') {
          const resultat =
            table === 'concours_inscriptions' && op === 'select'
              ? { data: tables.demandes, error: null }
              : { data: null, error: null }
          return (ok: (v: unknown) => void) => ok(resultat)
        }
        if (cle === 'maybeSingle' || cle === 'single') {
          return async () => {
            if (table === 'concours_inscriptions') return { data: tables.demandes[0] ?? null, error: null }
            if (table === 'concours') return { data: { etapes: ['Créer son compte'] }, error: null }
            if (table === 'formations') return { data: { slug: 'prepa-tcf' }, error: null }
            if (table === 'formation_enrollments' && op === 'select') return { data: tables.inscription ?? null, error: null }
            return { data: { id: 'enr-1' }, error: null }
          }
        }
        return (...args: unknown[]) => {
          if (cle === 'upsert' || cle === 'update' || cle === 'insert') {
            op = cle
            ecritures.push({ table, op: cle, valeur: args[0] })
          }
          if (cle === 'or') filtres.push(String(args[0]))
          return chaine
        }
      },
    })
    return chaine
  }
  return { client: { from } as unknown as SupabaseClient, ecritures, filtres }
}

const payee = {
  id: 'dem-1',
  user_id: 'u-1',
  formation_id: 'f-1',
  enrollment_id: null,
  paiement_statut: 'paye',
  besoin: 'preparation',
  telephone: '+24177000000',
  payment_amount_fcfa: 50_000,
  payment_reference: 'REF',
}

describe('ouvrirAccesApresPaiement', () => {
  beforeEach(() => vi.clearAllMocks())

  it('ouvre l’inscription à la formation quand le compte est connu', async () => {
    const { client, ecritures } = fauxClient({ demandes: [payee] })
    const r = await ouvrirAccesApresPaiement(client, 'dem-1')
    expect(r).toEqual({ etat: 'ouvert', formationSlug: 'prepa-tcf' })
    const upsert = ecritures.find((e) => e.op === 'upsert')
    expect(upsert?.valeur).toMatchObject({ formation_id: 'f-1', user_id: 'u-1', status: 'active', payment_amount_fcfa: 50_000 })
    expect(ecritures.find((e) => e.table === 'concours_inscriptions')?.valeur).toMatchObject({ enrollment_id: 'enr-1' })
  })

  it('attend la connexion du candidat sans compte', async () => {
    const { client, ecritures } = fauxClient({ demandes: [{ ...payee, user_id: null }] })
    expect(await ouvrirAccesApresPaiement(client, 'dem-1')).toEqual({ etat: 'sans_compte' })
    expect(ecritures).toHaveLength(0)
  })

  it('n’ouvre rien pour l’aide à l’inscription seule', async () => {
    const { client } = fauxClient({ demandes: [{ ...payee, besoin: 'inscription' }] })
    expect((await ouvrirAccesApresPaiement(client, 'dem-1')).etat).toBe('non_paye')
  })

  it('ne recrée pas un accès déjà ouvert', async () => {
    const { client, ecritures } = fauxClient({ demandes: [payee], inscription: { id: 'enr-0', status: 'active' } })
    expect(await ouvrirAccesApresPaiement(client, 'dem-1')).toEqual({ etat: 'deja', formationSlug: 'prepa-tcf' })
    expect(ecritures.some((e) => e.op === 'upsert')).toBe(false)
  })
})

describe('reclamerPrepasPayees', () => {
  it('rattache par e-mail seulement si l’adresse est vérifiée', async () => {
    const verifie = fauxClient({ demandes: [{ ...payee, user_id: null }] })
    const slug = await reclamerPrepasPayees(verifie.client, 'c-1', {
      id: 'u-9',
      email: 'Awa@Exemple.ga',
      email_confirmed_at: '2026-12-01T00:00:00Z',
    })
    expect(slug).toBe('prepa-tcf')
    expect(verifie.filtres[0]).toBe('user_id.eq.u-9,and(user_id.is.null,email.eq.awa@exemple.ga)')

    const nonVerifie = fauxClient({ demandes: [] })
    await reclamerPrepasPayees(nonVerifie.client, 'c-1', { id: 'u-9', email: 'awa@exemple.ga', email_confirmed_at: null })
    expect(nonVerifie.filtres).toHaveLength(0)
  })
})

describe('lireEtapesPayees', () => {
  const user = { id: 'u-1', email: 'Eleve@Exemple.com', email_confirmed_at: '2026-12-01T00:00:00Z' }

  it('ne montre rien sans paiement', async () => {
    const { client } = fauxClient({ demandes: [] })
    expect(await lireEtapesPayees(client, 'c-1', user, false)).toEqual([])
  })

  it('montre les étapes après paiement, ou à l’élève déjà inscrit', async () => {
    const { client, filtres } = fauxClient({ demandes: [{ id: 'dem-1' }] })
    expect(await lireEtapesPayees(client, 'c-1', user, false)).toEqual(['Créer son compte'])
    expect(filtres).toEqual(['user_id.eq.u-1,and(user_id.is.null,email.eq.eleve@exemple.com)'])
    expect(await lireEtapesPayees(fauxClient({ demandes: [] }).client, 'c-1', user, true)).toEqual(['Créer son compte'])
  })

  it('ignore une adresse non vérifiée', async () => {
    const { client, filtres } = fauxClient({ demandes: [] })
    await lireEtapesPayees(client, 'c-1', { ...user, email_confirmed_at: null }, false)
    expect(filtres).toEqual([])
  })
})
