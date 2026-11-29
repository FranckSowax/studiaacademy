import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EbillingError,
  createInvoice,
  getBillState,
  isEbillingConfigured,
  resetEbillingToken,
  sendUssdPush,
} from './client'

const ENV = {
  EBILLING_API_ID: 'id-test',
  EBILLING_API_SECRET: 'secret-test',
  EBILLING_AUTH_URL: 'https://ebilling.test/auth',
  EBILLING_CREATE_INVOICE_URL: 'https://ebilling.test/create-invoice',
  EBILLING_SEND_USSD_PUSH_URL: 'https://ebilling.test/send-ussd-push',
  EBILLING_USER_NAME: 'user-test',
  EBILLING_SHARED_KEY: 'key-test',
  EBILLING_SERVER_URL: 'https://read.test/e_bills/',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const INVOICE = {
  amount: 95000,
  reference: 'STU-F1-0001-1700000000',
  description: 'Inscription STU-F1-0001',
  payerMsisdn: '077123456',
  payerLastName: 'Nom',
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
  resetEbillingToken()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('configuration', () => {
  it('complète quand toutes les variables sont là', () => {
    expect(isEbillingConfigured()).toBe(true)
  })
  it('incomplète dès qu’une variable manque', async () => {
    vi.stubEnv('EBILLING_SHARED_KEY', '')
    expect(isEbillingConfigured()).toBe(false)
    await expect(getBillState('42')).rejects.toMatchObject({ kind: 'config' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('création de facture', () => {
  it('s’authentifie puis envoie la facture avec le jeton Bearer', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'tok', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ e_bills: [{ bill_id: '5550001' }] }))

    await expect(createInvoice(INVOICE)).resolves.toBe('5550001')

    const [authUrl, authInit] = fetchMock.mock.calls[0]
    expect(authUrl).toBe(ENV.EBILLING_AUTH_URL)
    expect(authInit.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(authInit.body).toBe('api_id=id-test&api_secret=secret-test')

    const [invoiceUrl, invoiceInit] = fetchMock.mock.calls[1]
    expect(invoiceUrl).toBe(ENV.EBILLING_CREATE_INVOICE_URL)
    expect(invoiceInit.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(invoiceInit.body)).toEqual({
      payer_email: '',
      payer_msisdn: '077123456',
      amount: 95000,
      short_description: 'Inscription STU-F1-0001',
      label: 'STU-F1-0001-1700000000',
      payer_last_name: 'Nom',
      payer_first_name: '',
    })
  })

  it('réutilise le jeton en cache', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'tok', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ e_bills: [{ bill_id: 1 }] }))
      .mockResolvedValueOnce(json({ e_bills: [{ bill_id: 2 }] }))
    await createInvoice(INVOICE)
    await createInvoice(INVOICE)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('refus : remonte error_description et vide le jeton', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'tok' }))
      .mockResolvedValueOnce(json({ error_description: 'label déjà utilisé' }, 422))
      .mockResolvedValueOnce(json({ access_token: 'tok2' }))
      .mockResolvedValueOnce(json({ e_bills: [{ bill_id: '9' }] }))

    await expect(createInvoice(INVOICE)).rejects.toMatchObject({ kind: 'refus', status: 422, message: 'label déjà utilisé' })
    await expect(createInvoice(INVOICE)).resolves.toBe('9')
    expect(fetchMock.mock.calls[2][0]).toBe(ENV.EBILLING_AUTH_URL)
  })

  it('refuse un montant non entier sans appeler eBilling', async () => {
    await expect(createInvoice({ ...INVOICE, amount: 95000.5 })).rejects.toBeInstanceOf(EbillingError)
    await expect(createInvoice({ ...INVOICE, amount: 0 })).rejects.toBeInstanceOf(EbillingError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('réponse sans bill_id : issue inconnue', async () => {
    fetchMock.mockResolvedValueOnce(json({ access_token: 'tok' })).mockResolvedValueOnce(json({ e_bills: [] }))
    await expect(createInvoice(INVOICE)).rejects.toMatchObject({ kind: 'reseau' })
  })

  it('authentification refusée', async () => {
    fetchMock.mockResolvedValueOnce(json({ message: 'invalid credentials' }, 401))
    await expect(createInvoice(INVOICE)).rejects.toMatchObject({ kind: 'refus', status: 401, step: 'authentification' })
  })

  it('jeton accepté mais facture refusée : l’étape distingue les deux cas', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ access_token: 'tok' }))
      .mockResolvedValueOnce(json({ message: 'You are not authorized to perform this action' }, 401))
    await expect(createInvoice(INVOICE)).rejects.toMatchObject({ kind: 'refus', status: 401, step: 'facture' })
  })
})

describe('push USSD', () => {
  it('envoie le nom de collecte de l’opérateur', async () => {
    fetchMock.mockResolvedValueOnce(json({ access_token: 'tok' })).mockResolvedValueOnce(json({}))
    await sendUssdPush('5550001', 'moov_money', '066123456')
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe(ENV.EBILLING_SEND_USSD_PUSH_URL)
    expect(JSON.parse(init.body)).toEqual({ bill_id: '5550001', payment_system_name: 'moovmoney1', payer_msisdn: '066123456' })
  })

  it('erreur 5xx : type réseau', async () => {
    fetchMock.mockResolvedValueOnce(json({ access_token: 'tok' })).mockResolvedValueOnce(json({ message: 'oops' }, 503))
    await expect(sendUssdPush('1', 'airtel_money', '077123456')).rejects.toMatchObject({ kind: 'reseau', status: 503 })
  })
})

describe('lecture d’état', () => {
  it('utilise Basic auth et lit les trois champs', async () => {
    fetchMock.mockResolvedValueOnce(json({ state: 'processed', ps_transaction_id: 'MP123', payment_system_name: 'airtelmoney' }))
    await expect(getBillState('5550001')).resolves.toEqual({
      state: 'processed',
      psTransactionId: 'MP123',
      paymentSystemName: 'airtelmoney',
    })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://read.test/e_bills/5550001')
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('user-test:key-test').toString('base64')}`)
  })

  it('timeout ou coupure : erreur réseau sans détail technique', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNRESET secret-in-headers'))
    const error = await getBillState('1').catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'reseau', message: 'eBilling injoignable' })
  })

  it('réponse illisible : erreur réseau', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }))
    await expect(getBillState('1')).rejects.toMatchObject({ kind: 'reseau' })
  })
})
