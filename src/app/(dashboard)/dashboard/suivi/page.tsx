export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { lireFormationsSuivies } from '@/lib/entreprise/suivi-acces'
import { avecRetour } from '@/lib/auth/retour'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Mon suivi — Studia Academy', robots: { index: false, follow: false } }

/** Adresse courte à donner aux participants : ouvre le suivi de leur formation, ou la liste s'il y en a plusieurs. */
export default async function MesSuivisPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect(avecRetour('/login', '/dashboard/suivi'))
  const formations = await lireFormationsSuivies(createAdminClient(), data.user.id)
  if (formations.length === 1) redirect(`/dashboard/suivi/${formations[0].espaceId}`)
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Mon suivi après formation</h1>
      {formations.length === 0 ? (
        <p className="text-[15px] text-gray-700">
          Aucun suivi n’est ouvert sur ce compte. Si vous avez suivi un atelier Studia, connectez-vous avec l’adresse e-mail donnée pendant la séance.
        </p>
      ) : (
        <ul className="space-y-3">
          {formations.map((f) => (
            <li key={f.espaceId}>
              <Link href={`/dashboard/suivi/${f.espaceId}`} className="block rounded-2xl border bg-white p-4 font-semibold text-gray-900 hover:border-[#e97e42]">{f.titre}</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
