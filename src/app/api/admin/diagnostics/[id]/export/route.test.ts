import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Export des réponses d'un diagnostic : réservé aux admins, jamais mis en cache. */

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const FICHE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE = {
  accroche: 'Où part votre temps à la brasserie ?', exemples_fonction: [], interets_libelles: {},
  taches: [{ id: 'emails', label: 'Traiter les e-mails', d: ['*'], kw: ['mail', 'message', 'courrier'], pistes: [] }],
}
const REPONSE = {
  id: 'r-1', departement_id: 'maint', departement_libre: null,
  contenu: {
    v: 1, cid: 'CIDSECRET-1', dept: 'maint', deptLibre: '', famille: null, fonction: '=Technicien', level: 1,
    tasks: [{ id: 'emails', label: 'Traiter les e-mails', freq: 'jour', dur: 'd22', source: [], pain: [], format: null, audience: [], wish: [], ideal: '', custom: false, hours: 84, potential: 50 }],
    interests: [], formatPref: [], brakes: [], question: '', totalHours: 84,
  },
  total_heures: 84, incoherente: false, envois: 1, recue_le: '2026-12-01T08:15:30.000Z',
}

const etat = {
  admin: true,
  diagnostic: null as Record<string, unknown> | null,
  /** Les lignes de la table des réponses, telles que la base les rend (cid compris). */
  lignes: [] as unknown[],
  /** La base refuse la lecture des réponses. */
  echec: false,
}
const clientsService = vi.fn()
const lireDiagnostic = vi.fn(async () => etat.diagnostic)
const lireReponses = vi.fn()

/**
 * Fausse table des réponses. WHY: la vraie `lireReponses` est exécutée — c'est elle qui retire
 * l'identifiant de navigateur ; la remplacer ferait passer le test sans rien prouver.
 */
const clientService = {
  from() {
    const requete = {
      select: () => requete,
      eq: () => requete,
      order: () => requete,
      range: async (debut: number, fin: number) =>
        etat.echec ? { data: null, error: { code: 'XX000' } } : { data: etat.lignes.slice(debut, fin + 1), error: null },
    }
    return requete
  },
}

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => (clientsService(), clientService) }))
vi.mock('@/lib/diagnostic-ia/lecture', () => ({ lireDiagnostic: (...a: unknown[]) => lireDiagnostic(...(a as [])) }))
vi.mock('@/lib/diagnostic-ia/reponses-lecture', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/diagnostic-ia/reponses-lecture')>()
  return {
    ...reel,
    lireReponses: (...a: Parameters<typeof reel.lireReponses>) => (lireReponses(...a), reel.lireReponses(...a)),
  }
})

import { GET } from './route'

const appeler = (id: string, format?: string) =>
  GET(new Request(`https://www.studia.academy/api/admin/diagnostics/${id}/export${format === undefined ? '' : `?format=${format}`}`), {
    params: Promise.resolve({ id }),
  })

beforeEach(() => {
  etat.admin = true
  etat.diagnostic = { id: ID, statut: 'publie', fiche: FICHE, config: CATALOGUE }
  etat.lignes = [REPONSE]
  etat.echec = false
  vi.spyOn(console, 'error').mockImplementation(() => {})
  clientsService.mockClear()
  lireDiagnostic.mockClear()
  lireReponses.mockClear()
})

describe('GET /api/admin/diagnostics/[id]/export', () => {
  it('refuse un compte non admin avant tout accès à la base', async () => {
    etat.admin = false
    await expect(appeler(ID, 'csv')).rejects.toThrow('REDIRECTION')
    await expect(appeler(ID, 'json')).rejects.toThrow('REDIRECTION')
    expect(clientsService).not.toHaveBeenCalled()
    expect(lireDiagnostic).not.toHaveBeenCalled()
    expect(lireReponses).not.toHaveBeenCalled()
  })

  it('répond 404 pour un identifiant invalide, sans lire la base', async () => {
    const r = await appeler('pas-un-uuid', 'csv')
    expect(r.status).toBe(404)
    expect(lireDiagnostic).not.toHaveBeenCalled()
  })

  it('répond 404 pour une demande introuvable', async () => {
    etat.diagnostic = null
    const r = await appeler(ID, 'csv')
    expect(r.status).toBe(404)
    expect(await r.json()).toEqual({ error: 'Demande introuvable' })
    expect(lireReponses).not.toHaveBeenCalled()
  })

  it('répond 400 pour un format inconnu', async () => {
    const r = await appeler(ID, 'xlsx')
    expect(r.status).toBe(400)
    expect(lireReponses).not.toHaveBeenCalled()
  })

  it('répond 409 quand il n’y a aucune réponse', async () => {
    etat.lignes = []
    for (const format of ['csv', 'json']) {
      const r = await appeler(ID, format)
      expect(r.status).toBe(409)
      expect(await r.json()).toEqual({ error: 'Aucune réponse à exporter pour le moment.' })
    }
  })

  it('répond 503 quand les réponses sont illisibles, plutôt qu’un fichier incomplet', async () => {
    etat.echec = true
    const r = await appeler(ID, 'csv')
    expect(r.status).toBe(503)
    expect(r.headers.get('Content-Disposition')).toBeNull()
  })

  it('répond 409 au-delà de 5 000 réponses, plutôt qu’un export tronqué', async () => {
    etat.lignes = Array.from({ length: 5001 }, (_, n) => ({ ...REPONSE, id: `r-${n}` }))
    for (const format of ['csv', 'json']) {
      const r = await appeler(ID, format)
      expect(r.status).toBe(409)
      expect(await r.json()).toEqual({ error: 'Trop de réponses pour un export complet.' })
      expect(r.headers.get('Content-Disposition')).toBeNull()
    }
  })

  it('date le fichier à l’heure de Libreville', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T23:30:00.000Z') })
    try {
      const r = await appeler(ID, 'csv')
      expect(r.headers.get('Content-Disposition')).toBe('attachment; filename="diagnostic-brasserie-du-nord-2026-12-02.csv"')
    } finally {
      vi.useRealTimers()
    }
  })

  it('répond 409 quand le catalogue enregistré est illisible', async () => {
    etat.diagnostic = { ...etat.diagnostic!, config: { taches: [] } }
    expect((await appeler(ID, 'csv')).status).toBe(409)
  })

  it('sert le CSV en pièce jointe, sans cache, formules neutralisées', async () => {
    const r = await appeler(ID, 'csv')
    expect(r.status).toBe(200)
    expect(r.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
    expect(r.headers.get('Content-Disposition')).toMatch(/^attachment; filename="diagnostic-brasserie-du-nord-\d{4}-\d{2}-\d{2}\.csv"$/)
    expect(r.headers.get('Cache-Control')).toBe('private, no-store')
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff')
    // Le BOM est retiré par le décodage du corps ; l'export lui-même est testé dans export.test.ts.
    const texte = await r.text()
    expect(texte).toContain('Département;Fonction')
    expect(texte).toContain(";'=Technicien;")
    expect(texte).not.toContain('CIDSECRET')
    expect(lireReponses).toHaveBeenCalledWith(expect.anything(), ID)
  })

  it('sert le CSV par défaut quand le format n’est pas précisé', async () => {
    const r = await appeler(ID)
    expect(r.status).toBe(200)
    expect(r.headers.get('Content-Type')).toBe('text/csv; charset=utf-8')
  })

  it('sert le JSON en pièce jointe, sans cache et sans identifiant de navigateur', async () => {
    const r = await appeler(ID, 'json')
    expect(r.status).toBe(200)
    expect(r.headers.get('Content-Type')).toBe('application/json; charset=utf-8')
    expect(r.headers.get('Content-Disposition')).toMatch(/^attachment; filename="diagnostic-brasserie-du-nord-\d{4}-\d{2}-\d{2}\.json"$/)
    expect(r.headers.get('Cache-Control')).toBe('private, no-store')
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const texte = await r.text()
    // La ligne lue en base porte bien un cid : c'est la lecture qui l'a retiré.
    expect(JSON.stringify(etat.lignes)).toContain('CIDSECRET')
    expect(texte).not.toContain('cid')
    expect(texte).not.toContain('CIDSECRET')
    expect(JSON.parse(texte)).toHaveLength(1)
  })
})
