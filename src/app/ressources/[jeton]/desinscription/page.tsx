export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { Desinscription } from '@/components/entreprise/Desinscription'
import { lireDestinatairePourDesinscription } from '@/lib/entreprise/relance-acces'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Désinscription — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

// Même limiteur (et même compteur) que la page de ressources.
const LECTURES_PAR_IP: RateLimitRule = { limit: 600, windowSeconds: 3600 }

/** Désinscription par le lien personnel : toujours possible, même après 60 jours ou si l'espace est dépublié. */
export default async function DesinscriptionPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  if (!(await consumeRateLimit(`ressources:${await currentClientIp()}`, LECTURES_PAR_IP))) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="max-w-md space-y-2 rounded-2xl border bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
          <h1 className="text-xl font-bold text-gray-900">Trop de demandes</h1>
          <p className="text-sm text-gray-600">Réessayez dans quelques minutes.</p>
        </div>
      </main>
    )
  }
  const cible = await lireDestinatairePourDesinscription(createAdminClient(), jeton)
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="max-w-md space-y-4 rounded-2xl border bg-white p-8">
        <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
        {cible ? (
          <>
            <h1 className="text-xl font-bold text-gray-900">Ne plus recevoir nos messages de suivi</h1>
            <p className="text-sm text-gray-600">Vous ne recevrez plus de relance après vos formations. Vos ressources restent accessibles.</p>
            <Desinscription jeton={jeton} dejaFait={cible.desinscrit} />
            <Link href={`/ressources/${jeton}`} className="block text-sm font-medium text-[#a84d16]">Retour à mes ressources</Link>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-gray-900">Ce lien n’est plus valable</h1>
            <p className="text-sm text-gray-600">Pour ne plus recevoir nos messages, écrivez à contact@studia.academy.</p>
          </>
        )}
      </div>
    </main>
  )
}
