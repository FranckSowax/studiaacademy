import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { demanderTicketFormateur, peutEntrerCommeFormateur } from './formateur'

const fiche = (role: string, is_active = true) => ({ user_id: 'u1', role, is_active })

describe('peutEntrerCommeFormateur', () => {
  it('admin et super admin, avec ou sans fiche', () => {
    expect(peutEntrerCommeFormateur('admin')).toBe(true)
    expect(peutEntrerCommeFormateur('super_admin', null)).toBe(true)
    expect(peutEntrerCommeFormateur('admin', fiche('admin'))).toBe(true)
  })

  it('fiche « formateur » active, sans rôle d’équipe', () => {
    expect(peutEntrerCommeFormateur(null, fiche('formateur'))).toBe(true)
  })

  it('ni agent messagerie, ni compte sans fiche (élève, professeur en libre-service)', () => {
    expect(peutEntrerCommeFormateur('agent', fiche('agent'))).toBe(false)
    expect(peutEntrerCommeFormateur('agent')).toBe(false)
    expect(peutEntrerCommeFormateur(null)).toBe(false)
    expect(peutEntrerCommeFormateur(null, null)).toBe(false)
  })

  it('une fiche désactivée coupe tout, même pour un admin', () => {
    expect(peutEntrerCommeFormateur(null, fiche('formateur', false))).toBe(false)
    expect(peutEntrerCommeFormateur('admin', fiche('admin', false))).toBe(false)
    expect(peutEntrerCommeFormateur('super_admin', fiche('formateur', false))).toBe(false)
  })
})

describe('estFicheFormateurActive', () => {
  it('vrai seulement pour une fiche « formateur » active', async () => {
    const { estFicheFormateurActive } = await import('./formateur')
    expect(estFicheFormateurActive(fiche('formateur'))).toBe(true)
    expect(estFicheFormateurActive(fiche('formateur', false))).toBe(false)
    expect(estFicheFormateurActive(fiche('admin'))).toBe(false)
    expect(estFicheFormateurActive(fiche('agent'))).toBe(false)
    expect(estFicheFormateurActive(null)).toBe(false)
    expect(estFicheFormateurActive(undefined)).toBe(false)
  })
})

describe('demanderTicketFormateur : corps du ticket', () => {
  const config = { url: 'https://live.test', secret: 'secret-de-test-studia-live-0123456789abcdef' }
  const entree = 'https://live.test/entree/formateur?t=x'

  async function appel(formateur: { email: string; prenom: string; sessionsSeules?: boolean }) {
    const fauxFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ url: entree }), { status: 200 }))
    vi.stubGlobal('fetch', fauxFetch)
    const resultat = await demanderTicketFormateur(config, formateur)
    const init = fauxFetch.mock.calls[0][1] as RequestInit
    return { resultat, init, corps: init.body as string }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sans sessionsSeules : corps { email, prenom }, aucune clé « cours »', async () => {
    const { resultat, corps } = await appel({ email: ' Awa@Exemple.GA ', prenom: 'Awa' })
    expect(resultat).toEqual({ ok: true, url: entree })
    expect(corps).toBe('{"email":"awa@exemple.ga","prenom":"Awa"}')
    expect(JSON.parse(corps)).not.toHaveProperty('cours')
  })

  it('sessionsSeules à false : identique à l’absence du drapeau', async () => {
    const { corps } = await appel({ email: 'awa@exemple.ga', prenom: 'Awa', sessionsSeules: false })
    expect(corps).toBe('{"email":"awa@exemple.ga","prenom":"Awa"}')
  })

  it('sessionsSeules : corps { email, prenom, cours: [] }', async () => {
    const { corps } = await appel({ email: 'awa@exemple.ga', prenom: 'Awa', sessionsSeules: true })
    expect(corps).toBe('{"email":"awa@exemple.ga","prenom":"Awa","cours":[]}')
  })

  it.each([false, true])('la signature porte sur le corps exact envoyé (sessionsSeules : %s)', async (sessionsSeules) => {
    const { init, corps } = await appel({ email: 'awa@exemple.ga', prenom: 'Awa', sessionsSeules })
    const entetes = new Headers(init.headers)
    const ts = entetes.get('x-studia-timestamp') as string
    const attendue = createHmac('sha256', config.secret).update(`${ts}.${corps}`).digest('hex')
    expect(entetes.get('x-studia-signature')).toBe(attendue)
  })
})
