export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { Check } from 'lucide-react'
import { SondageVote } from '@/components/entreprise/SondageVote'
import { CONTACT_STUDIA } from '@/lib/entreprise/bilan'
import { lireSondagePublic } from '@/lib/entreprise/sondage-acces'
import { createAdminClient } from '@/lib/supabase/admin'

// Page réservée aux équipes de l'entreprise, par lien : jamais indexée.
export const metadata: Metadata = {
  title: 'Une formation pour votre équipe — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

/**
 * Présentation d'une formation proposée à une entreprise, pour ses
 * salariés : ce que l'on y apprend, sous quelle forme, un vote
 * « intéressé / pas intéressé » et les résultats du sondage, visibles de
 * tous sur ce même lien. Aucun prix, aucun nom, aucun résultat de session.
 */
export default async function SondagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const sondage = await lireSondagePublic(createAdminClient(), token)

  if (!sondage) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="max-w-md rounded-2xl border bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
          <h1 className="mt-3 text-xl font-bold text-gray-900">Ce lien n’est plus valable</h1>
          <p className="mt-2 text-sm text-gray-600">Demandez le lien à jour à la personne qui vous l’a transmis.</p>
        </div>
      </main>
    )
  }

  const c = sondage.contenu
  const dejaRepondu = (await cookies()).has(`sv_${sondage.id}`)
  const reperes = [c.format, c.duree, c.niveau].filter(Boolean)

  return (
    <main className="min-h-screen bg-slate-50 sm:py-8">
      <article className="mx-auto max-w-2xl overflow-hidden bg-white sm:rounded-3xl sm:border">
        {c.cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- couverture hébergée hors du domaine d'images configuré
          <img src={c.cover} alt="" className="aspect-video w-full object-cover" />
        ) : (
          <div className="aspect-[3/1] w-full bg-[#e97e42]" />
        )}

        <div className="space-y-7 px-6 py-7 sm:px-9">
          <header>
            <p className="text-sm font-semibold text-[#a84d16]">
              Studia Academy{c.entreprise ? ` · proposée à l’équipe de ${c.entreprise}` : ''}
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{c.titre}</h1>
            {reperes.length > 0 && <p className="mt-2 text-sm text-gray-600">{reperes.join(' · ')}</p>}
            {c.accroche && <p className="mt-3 text-[15px] leading-relaxed text-gray-700">{c.accroche}</p>}
          </header>

          {c.objectifs.length > 0 && (
            <section aria-labelledby="sondage-objectifs">
              <h2 id="sondage-objectifs" className="mb-3 text-lg font-bold text-gray-900">Ce que vous allez apprendre</h2>
              <ul className="space-y-2.5">
                {c.objectifs.map((o) => (
                  <li key={o} className="flex items-start gap-3 text-[15px] text-gray-800">
                    <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#fff7ed] text-[#a84d16]">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    {o}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {c.public && (
            <section aria-labelledby="sondage-public">
              <h2 id="sondage-public" className="mb-1 text-lg font-bold text-gray-900">Pour qui</h2>
              <p className="text-[15px] text-gray-700">{c.public}</p>
            </section>
          )}

          <section aria-label="Votre avis" className="border-t pt-6">
            <SondageVote jeton={token} dejaRepondu={dejaRepondu} resultatsInitiaux={sondage.resultats} />
          </section>

          <footer className="border-t pt-5 text-center text-xs text-gray-500">
            Une question sur cette formation ?{' '}
            <a href={`mailto:${CONTACT_STUDIA}`} className="font-medium text-[#a84d16] underline underline-offset-2">{CONTACT_STUDIA}</a>
          </footer>
        </div>
      </article>
    </main>
  )
}
