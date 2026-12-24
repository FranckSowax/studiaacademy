export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { InteractiveLessonView } from '@/components/formations/InteractiveLessonView'
import { QuizBlock } from '@/components/formations/QuizBlock'
import { lireDepot } from '@/lib/formateur/depots'
import { estJeton } from '@/lib/formateur/depots-regles'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { cn } from '@/lib/utils'
import type { FormationLesson } from '@/types/formation'

export const metadata: Metadata = {
  title: 'Relire ma formation — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

const LECTURES_PAR_IP: RateLimitRule = { limit: 600, windowSeconds: 3600 }
const LIEN_FICHIER = 'inline-flex rounded-xl border border-gray-900 px-5 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50'

/** /formateurs/suivi/<jeton>/relecture — le formateur relit les leçons avant leur mise en vente. */
export default async function RelecturePage({
  params,
  searchParams,
}: {
  params: Promise<{ jeton: string }>
  searchParams: Promise<{ lecon?: string }>
}) {
  const [{ jeton }, { lecon }] = await Promise.all([params, searchParams])
  if (!estJeton(jeton)) notFound()
  const suivi = `/formateurs/suivi/${jeton}`
  if (!(await consumeRateLimit(`depot-relecture:ip:${await currentClientIp()}`, LECTURES_PAR_IP))) redirect(suivi)
  const admin = createAdminClient()
  const { depot } = await lireDepot(admin, { jeton })
  // Ouverte seulement pendant la relecture : une version en cours de correction n'est pas montrée.
  if (!depot || depot.statut !== 'relecture' || !depot.formation_id) redirect(suivi)

  const { data } = await admin.from('formation_lessons').select('*').eq('formation_id', depot.formation_id).order('ordre', { ascending: true })
  const lecons = (data ?? []) as FormationLesson[]
  const index = Math.min(Math.max(1, Number.parseInt(lecon ?? '1', 10) || 1), Math.max(1, lecons.length)) - 1
  const courante = lecons[index]
  const interactive = (courante?.blocks?.length ?? 0) > 0

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6">
      <Link href={suivi} className="inline-flex items-center gap-2 text-sm font-semibold text-[#a84d16] hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Corriger ou valider
      </Link>
      <h1 className="mt-3 font-heading text-2xl font-extrabold text-gray-900">{depot.titre}</h1>
      {!courante ? (
        <p className="mt-4 text-gray-600">Aucune leçon à relire pour le moment. L’équipe vous présentera la formation sur place.</p>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[17rem_1fr]">
          <nav aria-label="Leçons">
            <ol className="space-y-1">
              {lecons.map((l, i) => (
                <li key={l.id}>
                  <Link
                    href={`${suivi}/relecture?lecon=${i + 1}`}
                    aria-current={i === index ? 'page' : undefined}
                    className={cn('block rounded-lg px-3 py-2 text-sm', i === index ? 'bg-[#fff7ed] font-semibold text-[#a84d16]' : 'text-gray-700 hover:bg-gray-50')}
                  >
                    {i + 1}. {l.titre}
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
          <article className="min-w-0 space-y-6">
            <h2 className="font-heading text-xl font-bold text-gray-900">{courante.titre}</h2>
            {interactive ? (
              // WHY: la clé remet les exercices à zéro quand on change de leçon.
              <InteractiveLessonView key={courante.id} blocks={courante.blocks ?? []} />
            ) : (
              courante.contenu && <p className="whitespace-pre-line text-gray-800">{courante.contenu}</p>
            )}
            {courante.video_url && <p><a href={courante.video_url} target="_blank" rel="noopener noreferrer" className={LIEN_FICHIER}>Voir la vidéo</a></p>}
            {courante.document_url && <p><a href={courante.document_url} target="_blank" rel="noopener noreferrer" className={LIEN_FICHIER}>Ouvrir le document</a></p>}
            {!interactive && (courante.quiz?.length ?? 0) > 0 && <QuizBlock key={courante.id} questions={courante.quiz ?? []} />}
          </article>
        </div>
      )}
    </div>
  )
}
