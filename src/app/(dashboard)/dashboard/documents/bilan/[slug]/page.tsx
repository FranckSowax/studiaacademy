export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft, CheckCircle, CircleDashed } from 'lucide-react'
import { BoutonImprimer } from '@/components/dashboard/BoutonImprimer'
import { lireParcours } from '@/lib/dashboard/parcours'
import { createClient } from '@/lib/supabase/server'

export const metadata = { title: 'Bilan de formation — Studia Academy' }

const jour = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null

const ETATS = { terminee: 'Formation terminée', en_cours: 'Formation en cours', a_demarrer: 'Formation pas encore commencée' }

/**
 * Bilan de formation de l'élève connecté, pour une formation qu'il suit :
 * avancement, résultats et compétences. Imprimable. Une formation à
 * laquelle l'élève n'est pas inscrit n'a pas de bilan (404).
 */
export default async function BilanFormationPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const parcours = await lireParcours()
  if (!parcours) redirect('/login?redirect=/dashboard/documents')
  const f = parcours.formations.find((x) => x.slug === slug)
  if (!f) notFound()

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: profil } = user
    ? await supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
    : { data: null }
  const nom = (profil?.full_name as string | null) || user?.email || ''

  const objectifs = f.objectifs.map((o) => o.trim()).filter(Boolean)
  const acquis = f.etat === 'terminee'
  const reperes = [
    { libelle: 'Avancement', valeur: `${f.avancement} %` },
    f.surLive
      ? { libelle: 'Exercices réussis', valeur: f.live ? `${f.live.reussis} sur ${f.live.total}` : '0' }
      : { libelle: 'Leçons terminées', valeur: `${f.leconsFaites} sur ${f.leconsTotal}` },
    { libelle: 'Points', valeur: f.points.toLocaleString('fr-FR') },
    ...(f.surLive && f.live?.niveau ? [{ libelle: 'Niveau', valeur: f.live.niveau }] : []),
    ...(f.meilleurQuiz !== null ? [{ libelle: 'Quiz final', valeur: `${f.meilleurQuiz} %` }] : []),
  ]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/dashboard/documents" className="inline-flex items-center gap-1 text-sm font-medium text-gray-600 hover:text-[#a84d16]">
          <ArrowLeft className="h-4 w-4" />
          Mes documents
        </Link>
        <BoutonImprimer />
      </div>

      <article className="space-y-6 rounded-2xl border border-[#f0ebe3] bg-white p-6 sm:p-8 print:border-0 print:p-0">
        <header>
          <p className="text-sm font-semibold text-[#a84d16]">Studia Academy · Bilan de formation</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">{f.titre}</h1>
          <p className="mt-1 text-sm text-gray-600">
            {nom}
            {f.categorie ? ` · ${f.categorie}` : ''} · établi le {jour(new Date().toISOString())}
          </p>
        </header>

        <section aria-label="État de la formation" className="rounded-xl bg-[#fbf8f3] p-4">
          <p className="font-semibold text-gray-900">{ETATS[f.etat]}</p>
          <p className="mt-0.5 text-sm text-gray-600">
            {[
              jour(f.inscritLe) ? `Inscription le ${jour(f.inscritLe)}` : null,
              acquis && jour(f.termineeLe) ? `terminée le ${jour(f.termineeLe)}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Dates non renseignées'}
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`Avancement : ${f.avancement} %`}>
            <div className="h-full rounded-full bg-[#e97e42]" style={{ width: `${f.avancement}%` }} />
          </div>
        </section>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {reperes.map((r) => (
            <div key={r.libelle} className="rounded-xl border border-[#f0ebe3] p-3">
              <dt className="text-xs text-gray-500">{r.libelle}</dt>
              <dd className="mt-0.5 text-lg font-bold tabular-nums text-gray-900">{r.valeur}</dd>
            </div>
          ))}
        </dl>

        {objectifs.length > 0 && (
          <section aria-labelledby="bilan-competences">
            <h2 id="bilan-competences" className="mb-3 text-lg font-bold text-gray-900">
              {acquis ? 'Compétences acquises' : 'Compétences visées'}
            </h2>
            <ul className="space-y-2">
              {objectifs.map((o) => (
                <li key={o} className="flex items-start gap-2 text-sm text-gray-800">
                  {acquis ? (
                    <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600" />
                  ) : (
                    <CircleDashed className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
                  )}
                  {o}
                </li>
              ))}
            </ul>
            {!acquis && (
              <p className="mt-3 text-sm text-gray-600">Ces compétences seront validées quand la formation sera terminée.</p>
            )}
          </section>
        )}
      </article>
    </div>
  )
}
