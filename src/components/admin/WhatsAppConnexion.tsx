'use client'

import { useEffect, useState, useTransition } from 'react'
import { CheckCircle, Loader2, QrCode, RefreshCw, Smartphone, TriangleAlert } from 'lucide-react'
import { codeLiaisonWhatsApp, etatWhatsApp, redemarrerWhatsApp } from '@/lib/whatsapp/connexion-actions'
import { libelleStatut, type EtatWhatsApp } from '@/lib/whatsapp/connexion'

const BOUTON = 'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60'

/**
 * Écran de connexion du compte WhatsApp : état de la session, QR code
 * rafraîchi tout seul, code de liaison par numéro, redémarrage.
 */
export function WhatsAppConnexion({ initial }: { initial: EtatWhatsApp }) {
  const [etat, setEtat] = useState(initial)
  const [enCours, demarrer] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  const [telephone, setTelephone] = useState('')
  const [code, setCode] = useState<string | null>(null)

  // Le QR code change toutes les 20 secondes : on relit l'état régulièrement
  // tant que la session n'est pas connectée.
  const connecte = etat.statut === 'WORKING'
  useEffect(() => {
    if (!etat.configure) return
    const id = setInterval(() => {
      etatWhatsApp().then(setEtat).catch(() => undefined)
    }, connecte ? 30_000 : 4_000)
    return () => clearInterval(id)
  }, [connecte, etat.configure])

  const redemarrer = () => {
    setMessage(null)
    setCode(null)
    demarrer(async () => {
      const r = await redemarrerWhatsApp()
      setMessage(r.ok ? 'Session relancée. Le QR code apparaît dans quelques secondes.' : (r.erreur ?? 'Redémarrage impossible.'))
      setEtat(await etatWhatsApp())
    })
  }

  const demanderCode = () => {
    setMessage(null)
    setCode(null)
    demarrer(async () => {
      const r = await codeLiaisonWhatsApp(telephone)
      if (r.ok && r.code) setCode(r.code)
      else setMessage(r.erreur ?? 'Code indisponible.')
    })
  }

  return (
    <div className="space-y-5">
      <section
        aria-label="État de la connexion"
        className={`flex flex-wrap items-center gap-3 rounded-2xl border p-5 ${connecte ? 'border-green-200 bg-green-50' : 'border-[#fed7aa] bg-[#fff7ed]'}`}
      >
        {connecte ? <CheckCircle className="h-6 w-6 text-green-600" /> : <TriangleAlert className="h-6 w-6 text-[#a84d16]" />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900" role="status">{libelleStatut(etat.statut)}</p>
          <p className="text-sm text-gray-600">
            Session « {etat.session || 'non définie'} »{etat.numero ? ` · numéro relié : +${etat.numero}` : ''}
          </p>
          {etat.erreur && <p className="mt-1 text-sm text-red-700">{etat.erreur}</p>}
        </div>
        <button type="button" onClick={redemarrer} disabled={enCours || !etat.configure} className={`${BOUTON} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`}>
          {enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Redémarrer la session
        </button>
      </section>

      {message && <p role="alert" className="rounded-xl border bg-white p-3 text-sm text-gray-700">{message}</p>}

      {!connecte && etat.configure && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section aria-labelledby="wa-qr" className="rounded-2xl border bg-white p-5">
            <h2 id="wa-qr" className="flex items-center gap-2 text-lg font-bold text-gray-900">
              <QrCode className="h-5 w-5 text-[#e97e42]" />
              Scanner le QR code
            </h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-gray-600">
              <li>Ouvrez WhatsApp sur le téléphone du compte.</li>
              <li>Réglages → Appareils connectés → Connecter un appareil.</li>
              <li>Scannez le code ci-dessous. Il se renouvelle tout seul.</li>
            </ol>
            <div className="mt-4 flex min-h-64 items-center justify-center rounded-xl bg-slate-50 p-4">
              {etat.qr ? (
                // eslint-disable-next-line @next/next/no-img-element -- image générée à la volée, en data URL
                <img src={etat.qr} alt="QR code de connexion WhatsApp" className="h-64 w-64" />
              ) : (
                <p className="flex items-center gap-2 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  QR code en préparation. S’il n’arrive pas, redémarrez la session.
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="wa-code" className="rounded-2xl border bg-white p-5">
            <h2 id="wa-code" className="flex items-center gap-2 text-lg font-bold text-gray-900">
              <Smartphone className="h-5 w-5 text-[#e97e42]" />
              Ou se connecter avec un code
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Si le scan ne passe pas : dans WhatsApp, Appareils connectés → Connecter un appareil → « Connecter avec un numéro de
              téléphone », puis saisissez le code obtenu ici.
            </p>
            <label htmlFor="wa-telephone" className="mt-4 block text-sm font-medium text-gray-700">Numéro du compte WhatsApp</label>
            <div className="mt-1 flex flex-wrap gap-2">
              <input
                id="wa-telephone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="07 00 00 00"
                className="min-w-0 flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <button type="button" onClick={demanderCode} disabled={enCours || !telephone.trim()} className={`${BOUTON} bg-[#e97e42] text-white hover:bg-[#d56a2e]`}>
                Obtenir un code
              </button>
            </div>
            {code && (
              <p className="mt-4 rounded-xl bg-slate-50 p-4 text-center" role="status">
                <span className="block text-xs text-gray-500">Code à saisir sur le téléphone</span>
                <span className="mt-1 block font-mono text-3xl font-bold tracking-widest text-gray-900">{code}</span>
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
