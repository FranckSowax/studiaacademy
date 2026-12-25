import { beforeEach, describe, expect, it, vi } from 'vitest'
import { admin, base, viderBase, type Ligne } from '@/lib/prospection/base-memoire.test-helper'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require-admin', () => ({ requireAdmin: async () => ({ userId: 'a', role: 'admin' }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin }))

import { enregistrerDepartements } from './departements-actions'
import { departementsParSecteur } from './departements-secteur'
import { effectifsConnus, lireFiche, lireFicheProspect, type Fiche } from './fiche'
import { packGenerique } from './pack-generique'
import { SECTEURS_DIAGNOSTIC, SLUGS_SECTEURS_DIAGNOSTIC } from './secteurs'

const ID = '00000000-0000-4000-8000-000000000999'
const saisie = (secteur: string) => ({
  nom: 'Exemple', secteur, activite: 'Test', departements: departementsParSecteur(secteur), suite: 'inconnu' as const, licence_ia: 'inconnu' as const,
  contact: { nom: 'Awa Test', email: null, telephone: null },
})
const fiche = () => {
  const r = lireFicheProspect(saisie('industrie'), SLUGS_SECTEURS_DIAGNOSTIC)
  if (!r.ok) throw new Error(r.error)
  return r.fiche
}
const ligne = () => base.company_diagnostics[0] as Ligne & { fiche: Fiche }
const champs = () => ligne().fiche.departements.map(({ label, famille, effectif }) => ({ label, famille, effectif }))

beforeEach(() => {
  viderBase()
  const f = fiche()
  base.company_profiles = [{ id: 'e', origine: 'prospection' }]
  base.company_diagnostics = [{ id: ID, company_id: 'e', statut: 'a_valider', fiche: f, config: packGenerique(f.departements), origine_config: 'pack', updated_at: 't0' }]
})

it('accepte les inconnues pour un prospect, jamais pour le formulaire public', () => {
  for (const { slug } of SECTEURS_DIAGNOSTIC) expect(lireFicheProspect(saisie(slug), SLUGS_SECTEURS_DIAGNOSTIC).ok).toBe(true)
  expect(lireFiche(saisie('industrie'), SLUGS_SECTEURS_DIAGNOSTIC).ok).toBe(false)
  expect(effectifsConnus(fiche())).toBe(false)
})

describe('enregistrerDepartements', () => {
  it('recrée le catalogue quand un département change', async () => {
    const d = champs().filter((x) => x.famille !== 'qualite')
    expect(await enregistrerDepartements(ID, [...d, { label: 'Atelier', famille: 'production', effectif: 12 }])).toEqual({ ok: true })
    expect(ligne()).toMatchObject({ statut: 'a_valider', defauts: [] })
    expect(ligne().fiche.departements.at(-1)).toEqual({ id: 'atelier', label: 'Atelier', famille: 'production', effectif: 12 })
  })
  it('publié : seuls les effectifs changent', async () => {
    ligne().statut = 'publie'
    const config = ligne().config
    expect(await enregistrerDepartements(ID, champs().slice(1))).toMatchObject({ ok: false })
    expect(await enregistrerDepartements(ID, champs().map((x) => ({ ...x, effectif: 3 })))).toEqual({ ok: true })
    expect(ligne().config).toBe(config)
    expect(effectifsConnus(ligne().fiche)).toBe(true)
  })
  it('refuse le diagnostic d’un client et un effectif impossible', async () => {
    expect(await enregistrerDepartements(ID, champs().map((x) => ({ ...x, effectif: 0 })))).toMatchObject({ ok: false })
    base.company_profiles[0].origine = null
    expect(await enregistrerDepartements(ID, champs())).toMatchObject({ ok: false })
  })
})
