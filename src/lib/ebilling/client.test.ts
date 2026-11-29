import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PortailError,
  cheminPortail,
  isPaiementIntegreDisponible,
  lancerPaiementPortail,
  lireStatutPortail,
  nouvelleReference,
  urlRetour,
} from './client'
import { REFERENCE_RE } from './rules'

const REFERENCE = 'STUD_1764410000000_A1B2C3D4E5F6'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const html = () => new Response('<!DOCTYPE html><html><body>Vérification…</body></html>', { status: 200 })

const INIT_OK = { success: true, data: { external_reference: REFERENCE, status: 'pending', amount: 25000 } }
const FACTURE_OK = {
  success: true,
  data: {
    bill_id: 5550012345,
    external_reference: REFERENCE,
    amount: 25000,
    post_url: 'https://pay.test/facture',
    portal_url: 'https://portail.test/paiement/portal.php?x=1',
  },
}

const PAIEMENT = {
  reference: REFERENCE,
  amount: 25000,
  description: 'Formation Excel',
  payerPhone: '+241 77 12 34 56',
  payerName: 'Jean Client',
  payerEmail: 'jean@exemple.test',
}

let fetchMock: ReturnType<typeof vi.fn>

/** Champs du formulaire envoyé au n-ième appel. */
const champs = (appel: number) => new URLSearchParams(String((fetchMock.mock.calls[appel][1] as RequestInit).body))
const adresse = (appel: number) => String(fetchMock.mock.calls[appel][0])

beforeEach(() => {
  vi.stubEnv('PAIEMENT_PORTAIL_URL', 'https://portail.test/paiement/')
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://studia.test/')
  vi.stubEnv('PAIEMENT_PORTAIL_NUMERO', '')
  vi.stubEnv('PAIEMENT_PORTAIL_EMAIL', '')
  vi.stubEnv('PAIEMENT_MOBILE_MONEY', '')
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('configuration', () => {
  it('actif sans aucune clé, coupé par PAIEMENT_MOBILE_MONEY=off', () => {
    expect(isPaiementIntegreDisponible()).toBe(true)
    vi.stubEnv('PAIEMENT_MOBILE_MONEY', 'OFF')
    expect(isPaiementIntegreDisponible()).toBe(false)
  })

  it('référence imprévisible au bon format, différente à chaque appel', () => {
    const a = nouvelleReference()
    expect(REFERENCE_RE.test(a)).toBe(true)
    expect(nouvelleReference()).not.toBe(a)
  })

  it('adresses de retour et d’ouverture construites depuis la référence', () => {
    expect(urlRetour(REFERENCE)).toBe(`https://studia.test/paiement/verification?ref=${REFERENCE}`)
    expect(cheminPortail(REFERENCE)).toBe(`/paiement/${REFERENCE}/portail`)
  })
})

describe('lancement : inscription puis facture', () => {
  it('inscrit le paiement puis crée la facture, et renvoie bill_id et post_url', async () => {
    fetchMock.mockResolvedValueOnce(json(INIT_OK)).mockResolvedValueOnce(json(FACTURE_OK))

    await expect(lancerPaiementPortail(PAIEMENT)).resolves.toEqual({
      billId: '5550012345',
      postUrl: 'https://pay.test/facture',
    })

    expect(adresse(0)).toBe('https://portail.test/paiement/init.php')
    expect(Object.fromEntries(champs(0))).toEqual({
      external_reference: REFERENCE,
      amount: '25000',
      phone_number: '077123456',
      description: 'Formation Excel',
    })
    expect(adresse(1)).toBe('https://portail.test/paiement/portal.php?format=json')
    expect(Object.fromEntries(champs(1))).toEqual({
      amount: '25000',
      short_description: 'Formation Excel',
      reference: REFERENCE,
      email: 'jean@exemple.test',
      msisdn: '24177123456',
      name: 'Jean Client',
      callback_url: `https://studia.test/paiement/verification?ref=${REFERENCE}`,
      expiry_period: '60',
      format: 'json',
    })
  })

  it('envoie les en-têtes de navigateur attendus par la protection du portail', async () => {
    fetchMock.mockResolvedValueOnce(json(INIT_OK)).mockResolvedValueOnce(json(FACTURE_OK))
    await lancerPaiementPortail(PAIEMENT)
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    // Chaîne exacte du guide : le portail coupe la connexion sur une variante.
    expect(headers['User-Agent']).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
    )
    expect(headers.Origin).toBe('https://studia.test')
    expect(headers.Referer).toBe('https://studia.test/')
    expect(headers.Accept).toBe('application/json')
    expect(headers['Content-Type']).toBe('application/x-www-form-urlencoded')
  })

  it('numéro non gabonais : un numéro fixe valide est envoyé à la place', async () => {
    fetchMock.mockResolvedValueOnce(json(INIT_OK)).mockResolvedValueOnce(json(FACTURE_OK))
    vi.stubEnv('PAIEMENT_PORTAIL_NUMERO', '066 11 22 33')
    await lancerPaiementPortail({ ...PAIEMENT, payerPhone: '+33 6 12 34 56 78', payerEmail: null })
    expect(champs(0).get('phone_number')).toBe('066112233')
    expect(champs(1).get('msisdn')).toBe('24166112233')
    expect(champs(1).get('email')).toMatch(/@/)
  })

  it('montant hors bornes : refusé sans appel réseau', async () => {
    await expect(lancerPaiementPortail({ ...PAIEMENT, amount: 50 })).rejects.toMatchObject({ kind: 'refus' })
    await expect(lancerPaiementPortail({ ...PAIEMENT, amount: 600_000 })).rejects.toMatchObject({ kind: 'refus' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('inscription refusée : aucune facture n’est créée', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ success: false, error: 'Failed to initialize transaction in MySQL', details: 'External reference already exists' }),
    )
    const error = await lancerPaiementPortail(PAIEMENT).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(PortailError)
    expect(error).toMatchObject({ kind: 'refus', step: 'inscription', message: 'External reference already exists' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('page HTML à la place du JSON : portail bloqué', async () => {
    fetchMock.mockResolvedValueOnce(html())
    await expect(lancerPaiementPortail(PAIEMENT)).rejects.toMatchObject({ kind: 'bloque', step: 'inscription' })
  })

  it('facture refusée ou sans identifiant : erreur à l’étape facture', async () => {
    fetchMock.mockResolvedValueOnce(json(INIT_OK)).mockResolvedValueOnce(json({ success: false, error: 'Paramètre "amount" invalide' }))
    await expect(lancerPaiementPortail(PAIEMENT)).rejects.toMatchObject({ kind: 'refus', step: 'facture' })

    fetchMock.mockResolvedValueOnce(json(INIT_OK)).mockResolvedValueOnce(json({ success: true, data: { post_url: 'https://pay.test' } }))
    await expect(lancerPaiementPortail(PAIEMENT)).rejects.toMatchObject({ kind: 'reseau', step: 'facture' })
  })

  it('adresse de paiement non https : refusée', async () => {
    fetchMock
      .mockResolvedValueOnce(json(INIT_OK))
      .mockResolvedValueOnce(json({ success: true, data: { bill_id: '1', post_url: 'javascript:alert(1)' } }))
    await expect(lancerPaiementPortail(PAIEMENT)).rejects.toMatchObject({ kind: 'reseau', step: 'facture' })
  })

  it('timeout : erreur réseau, issue inconnue', async () => {
    fetchMock.mockRejectedValueOnce(new Error('timeout'))
    await expect(lancerPaiementPortail(PAIEMENT)).rejects.toMatchObject({ kind: 'reseau' })
  })
})

describe('statut', () => {
  it('paiement terminé : montant payé, opérateur et transaction', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        success: true,
        data: {
          external_reference: REFERENCE,
          status: 'completed',
          amount: 25000,
          currency: 'XAF',
          payment_system: 'airtelmoney',
          transaction_id: 'TX-1',
          is_completed: true,
          is_failed: false,
          is_pending: false,
        },
      }),
    )
    const etat = await lireStatutPortail(REFERENCE)
    expect(adresse(0)).toBe(`https://portail.test/paiement/check_status.php?external_reference=${REFERENCE}`)
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('GET')
    expect(etat).toMatchObject({ issue: 'paye', montant: 25000, transactionId: 'TX-1', paymentSystem: 'airtelmoney' })
    expect(etat.brut.status).toBe('completed')
  })

  it('échoué, en attente ou introuvable', async () => {
    fetchMock.mockResolvedValueOnce(json({ success: true, data: { status: 'expired', is_failed: true } }))
    expect((await lireStatutPortail(REFERENCE)).issue).toBe('echec')

    fetchMock.mockResolvedValueOnce(json({ success: true, data: { status: 'pending', amount: 100, is_pending: true } }))
    expect((await lireStatutPortail(REFERENCE)).issue).toBe('en_attente')

    fetchMock.mockResolvedValueOnce(json({ success: false, data: { status: 'not_found' } }, 404))
    expect(await lireStatutPortail(REFERENCE)).toMatchObject({ issue: 'en_attente', montant: null })
  })

  it('portail muet, bloqué ou en panne : erreur, jamais un échec de paiement', async () => {
    fetchMock.mockRejectedValueOnce(new Error('timeout'))
    await expect(lireStatutPortail(REFERENCE)).rejects.toMatchObject({ kind: 'reseau', step: 'statut' })

    fetchMock.mockResolvedValueOnce(html())
    await expect(lireStatutPortail(REFERENCE)).rejects.toMatchObject({ kind: 'bloque' })

    fetchMock.mockResolvedValueOnce(json({ error: 'panne' }, 503))
    await expect(lireStatutPortail(REFERENCE)).rejects.toMatchObject({ kind: 'reseau', status: 503 })
  })
})
