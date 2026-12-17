export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { Desinscription } from '@/components/entreprise/Desinscription'
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Désinscription — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

const maintenant = () => Date.now()

export default async function DesinscriptionPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const cible = await lireDestinataireParJeton(createAdminClient(), jeton, maintenant())
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="max-w-md space-y-4 rounded-2xl border bg-white p-8">
        <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
        {cible ? (
          <>
            <h1 className="text-xl font-bold text-gray-900">Ne plus recevoir nos messages de suivi</h1>
            <p className="text-sm text-gray-600">Vous ne recevrez plus de relance après vos formations. Vos ressources restent accessibles.</p>
            <Desinscription jeton={jeton} dejaFait={cible.destinataire.desinscrit} />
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
