'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BellRing, CalendarSearch, CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { avecRetour } from '@/lib/auth/retour'
import { activerAlerte, retirerAlerte } from '@/lib/concours/alertes-actions'
import type { EtatAlerte } from '@/lib/concours/alertes'

interface Props {
  concoursId: string
  slug: string
  /** Date de la dernière vérification réelle, en toutes lettres ; null si inconnue. */
  verifieeLe: string | null
  connecte: boolean
  alerte: EtatAlerte
  /** Lien WhatsApp de secours, tant que les alertes ne sont pas en service. */
  lienSecours: string
}

const BOUTON = 'min-h-11 rounded-xl bg-[#b8541c] px-5 font-semibold text-white hover:bg-[#a84d16]'

/** Encart d'une fiche sans date : dernière vérification, et inscription à l'alerte WhatsApp (compte et numéro requis). */
export function AlerteDate({ concoursId, slug, verifieeLe, connecte, alerte, lienSecours }: Props) {
  const router = useRouter()
  const [telephone, setTelephone] = useState(alerte.telephoneCompte ?? '')
  const [modifier, setModifier] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()
  const retour = `/concours/${slug}#alerte`

  const lancer = (geste: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    demarrer(async () => {
      setErreur(null)
      const r = await geste().catch(() => ({ ok: false as const, error: 'Connexion interrompue. Réessayez.' }))
      if (!r.ok) return setErreur(r.error)
      setModifier(false)
      router.refresh()
    })

  return (
    <section id="alerte" aria-labelledby="alerte-titre" className="scroll-mt-24 rounded-2xl border-2 border-[#e97e42] bg-white p-6">
      <h2 id="alerte-titre" className="flex items-center gap-2 font-heading text-lg font-extrabold text-gray-900">
        <CalendarSearch className="h-5 w-5 shrink-0 text-[#c4622a]" aria-hidden />
        Date pas encore publiée
      </h2>
      {verifieeLe && <p className="mt-1 text-sm font-semibold text-red-700">Vérifiée le {verifieeLe}</p>}

      {!alerte.disponible ? (
        <a href={lienSecours} target="_blank" rel="noopener noreferrer" className={`mt-4 inline-flex items-center gap-2 text-sm ${BOUTON}`}>
          <BellRing className="h-4 w-4" aria-hidden />
          Me prévenir sur WhatsApp
        </a>
      ) : !connecte ? (
        <>
          <p className="mt-3 text-sm text-gray-700">
            Recevez un message WhatsApp dès que la date est publiée. Il vous faut un compte gratuit et votre numéro WhatsApp.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={avecRetour('/signup', retour)} className={`inline-flex items-center gap-2 text-sm ${BOUTON}`}>
              <BellRing className="h-4 w-4" aria-hidden />
              Créer mon compte
            </Link>
            <Link href={avecRetour('/login', retour)} className="inline-flex min-h-11 items-center text-sm font-semibold text-gray-900 underline underline-offset-4">
              J’ai déjà un compte
            </Link>
          </div>
        </>
      ) : alerte.inscrit && !modifier ? (
        <div role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="flex gap-2">
            <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
            <span>
              C’est noté : nous vous écrirons au <strong className="whitespace-nowrap">+{alerte.inscrit}</strong> dès que la date est publiée.
            </span>
          </p>
          <div className="mt-1 flex flex-wrap gap-x-5 pl-6">
            <button type="button" onClick={() => { setTelephone(`+${alerte.inscrit}`); setModifier(true) }} className="min-h-11 font-semibold underline underline-offset-4">
              Changer de numéro
            </button>
            <button type="button" disabled={enCours} onClick={() => lancer(() => retirerAlerte(concoursId))} className="min-h-11 underline underline-offset-4">
              Ne plus me prévenir
            </button>
          </div>
        </div>
      ) : (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault()
            lancer(() => activerAlerte(concoursId, telephone))
          }}
        >
          <Label htmlFor="alerte-tel">Votre numéro WhatsApp</Label>
          <div className="mt-1 flex flex-col gap-3 sm:flex-row">
            <Input
              id="alerte-tel"
              type="tel"
              required
              autoComplete="tel"
              placeholder="+241 …"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              className="h-11 sm:max-w-60"
            />
            <Button type="submit" disabled={enCours} className={BOUTON}>
              <BellRing className="mr-2 h-4 w-4" aria-hidden />
              {enCours ? 'Enregistrement…' : 'Me prévenir sur WhatsApp'}
            </Button>
          </div>
          <p className="mt-2 text-xs text-gray-500">Un seul message, quand la date est publiée. Hors du Gabon, indiquez l’indicatif du pays.</p>
        </form>
      )}
      {erreur && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {erreur}
        </p>
      )}
    </section>
  )
}
